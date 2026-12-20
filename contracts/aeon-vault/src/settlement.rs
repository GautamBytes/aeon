use super::{VaultConfig, VaultError, MAX_BPS};

impl VaultConfig {
    pub(crate) fn settle_share(
        &mut self,
        share_bps: u32,
        new_claimed_bps: u32,
        balance: i128,
    ) -> Result<i128, VaultError> {
        let snapshot = self.unlocked_snapshot_balance;
        let denominator = i128::from(MAX_BPS);
        if self.claimed_bps == 0 {
            // One stroop per basis point makes every positive allocation payable.
            if snapshot < denominator {
                return Err(VaultError::PayoutTooSmall);
            }
            self.remaining_snapshot = Some(snapshot);
        }

        // Distribute before multiplying to avoid overflowing large token balances.
        let numerator = i128::from(share_bps);
        let floor = (snapshot / denominator) * numerator
            + ((snapshot % denominator) * numerator) / denominator;
        let payout = match self.remaining_snapshot {
            Some(remaining) if new_claimed_bps == MAX_BPS => remaining,
            // Legacy vaults upgraded mid-distribution have no record of rounding.
            // Their final claimant can safely receive only the floored share.
            _ => floor,
        };
        if payout <= 0 {
            return Err(VaultError::PayoutTooSmall);
        }
        if balance < self.remaining_snapshot.unwrap_or(payout) {
            return Err(VaultError::InsufficientVaultBalance);
        }
        if let Some(remaining) = self.remaining_snapshot {
            if payout > remaining {
                return Err(VaultError::InsufficientVaultBalance);
            }
            self.remaining_snapshot = Some(remaining - payout);
        }
        self.claimed_bps = new_claimed_bps;
        Ok(payout)
    }
}
