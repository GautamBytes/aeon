#![no_std]
#[path = "../../aeon-vault/src/settlement.rs"]
mod settlement;
use aeon_groth16_verifier::{verify_groth16, Groth16Proof, VerificationKey};
use aeon_yield_adapter::{
    BlendPoolClient, BlendRequest, BLEND_REQUEST_SUPPLY, BLEND_REQUEST_WITHDRAW,
};
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::bn254::Bn254Fr,
    token, vec, xdr::ToXdr, Address, Bytes, BytesN, ContractExecutable, Env, IntoVal, Symbol, U256,
};

pub const ML_DSA_CLAIM_CONTEXT: &[u8] = b"AEON_P30_HEIR_SEAL";
const CLAIM_MSG_PREFIX: &[u8] = b"AEON_CLAIM_V1:";
const HEARTBEAT_MSG_PREFIX: &[u8] = b"AEON_HEARTBEAT_V1:";
const MAX_BPS: u32 = 10_000;
const INSTANCE_TTL_THRESHOLD: u32 = 17_280;
const INSTANCE_TTL_EXTEND: u32 = 518_400;
const PERSISTENT_TTL_THRESHOLD: u32 = 17_280;
const PERSISTENT_TTL_EXTEND: u32 = 518_400;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Config,
    VerificationKey,
    Nullifier(BytesN<32>),
}

/// V2 VaultConfig demonstrating Protocol 28 CAP-86 zero-migration sparse unpacking:
/// Existing V1 vaults upgraded atomically via CAP-85 unpack cleanly with
/// `guardian_delay_secs == None` and `owner_pinned == None` — zero data migration required.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultConfig {
    pub owner: Address,
    pub token: Address,
    pub inactivity_secs: u64,
    pub last_heartbeat: u64,
    pub heartbeat_nonce: u64,
    pub passkey_pk: Option<BytesN<65>>,
    pub beneficiary_root: BytesN<32>,
    pub root_sealed: bool,
    pub estate_unlocked: bool,
    pub unlocked_snapshot_balance: i128,
    pub claimed_bps: u32,
    pub remaining_snapshot: Option<i128>,
    pub registry: Option<Address>,
    pub yield_adapter: Option<Address>,
    // --- New V2 fields unpacked via CAP-86 sparse deserialization ---
    pub guardian_delay_secs: Option<u64>,
    pub owner_pinned: Option<bool>,
    pub guardian: Option<Address>,
    pub hold_secs: Option<u64>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    InvalidInactivityPeriod = 1,
    InvalidVerificationKey = 2,
    InvalidAmount = 3,
    EstateAlreadyUnlocked = 4,
    BeneficiariesNotSealed = 5,
    InvalidMerkleRoot = 6,
    VaultStillActive = 7,
    InvalidShareBps = 8,
    NullifierAlreadySpent = 9,
    ShareBudgetExceeded = 10,
    InvalidZkProof = 11,
    PasskeyNotConfigured = 12,
    InsufficientVaultBalance = 13,
    YieldAdapterNotConfigured = 14,
    YieldPositionActive = 15,
    PayoutTooSmall = 16,
    SettlementIncomplete = 19,
    GuardianUnavailable = 17,
    InvalidHold = 18,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HeartbeatEvent {
    #[topic]
    pub vault: Address,
    pub timestamp: u64,
    pub nonce: u64,
    pub via_passkey: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BeneficiariesSealedEvent {
    #[topic]
    pub vault: Address,
    pub beneficiary_root: BytesN<32>,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EstateClaimedEvent {
    #[topic]
    pub vault: Address,
    #[topic]
    pub recipient: Address,
    pub nullifier: BytesN<32>,
    pub share_bps: u32,
    pub payout: i128,
    pub claimed_bps_total: u32,
}

fn load_config(env: &Env) -> VaultConfig {
    env.storage()
        .instance()
        .get(&DataKey::Config)
        .expect("vault not initialized")
}

fn save_config(env: &Env, cfg: &VaultConfig) {
    env.storage().instance().set(&DataKey::Config, cfg);
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
}

fn effective_unlock_at(cfg: &VaultConfig) -> u64 {
    let extra = cfg.guardian_delay_secs.unwrap_or(0);
    cfg.last_heartbeat
        .saturating_add(cfg.inactivity_secs)
        .saturating_add(extra)
        .saturating_add(cfg.hold_secs.unwrap_or(0))
}

fn build_claim_message(
    env: &Env,
    recipient: &Address,
    nullifier: &BytesN<32>,
    share_bps: u32,
) -> Bytes {
    let mut msg = Bytes::from_slice(env, CLAIM_MSG_PREFIX);
    msg.append(&env.current_contract_address().to_xdr(env));
    msg.append(&Bytes::from_slice(env, b":"));
    msg.append(&recipient.to_xdr(env));
    msg.append(&Bytes::from_slice(env, b":"));
    msg.append(&Bytes::from_slice(env, &nullifier.to_array()));
    msg.append(&Bytes::from_slice(env, b":"));
    msg.append(&Bytes::from_slice(env, &share_bps.to_be_bytes()));
    msg
}

fn build_heartbeat_digest(env: &Env, nonce: u64) -> soroban_sdk::crypto::Hash<32> {
    let mut msg = Bytes::from_slice(env, HEARTBEAT_MSG_PREFIX);
    msg.append(&env.current_contract_address().to_xdr(env));
    msg.append(&Bytes::from_slice(env, b":"));
    msg.append(&Bytes::from_slice(env, &nonce.to_be_bytes()));
    env.crypto().sha256(&msg)
}

fn sha256_to_bn254_limbs(env: &Env, pk: &BytesN<1952>) -> (Bn254Fr, Bn254Fr) {
    let pk_bytes = Bytes::from_slice(env, &pk.to_array());
    let digest: BytesN<32> = env.crypto().sha256(&pk_bytes).into();
    let arr = digest.to_array();

    let mut hi_bytes = [0u8; 32];
    hi_bytes[16..32].copy_from_slice(&arr[0..16]);
    let mut lo_bytes = [0u8; 32];
    lo_bytes[16..32].copy_from_slice(&arr[16..32]);

    (
        Bn254Fr::from_bytes(BytesN::from_array(env, &hi_bytes)),
        Bn254Fr::from_bytes(BytesN::from_array(env, &lo_bytes)),
    )
}

#[contract]
pub struct AeonVaultV2;

#[contractimpl]
impl AeonVaultV2 {
    pub fn __constructor(
        env: Env,
        owner: Address,
        token: Address,
        inactivity_secs: u64,
        vk: VerificationKey,
        passkey_pk: Option<BytesN<65>>,
        registry: Option<Address>,
    ) -> Result<(), VaultError> {
        if inactivity_secs == 0 {
            return Err(VaultError::InvalidInactivityPeriod);
        }
        if vk.ic.len() != 6 {
            return Err(VaultError::InvalidVerificationKey);
        }
        let bn254 = env.crypto().bn254();
        if !bn254.g1_is_on_curve(&vk.alpha_g1) {
            return Err(VaultError::InvalidVerificationKey);
        }
        for pt in vk.ic.iter() {
            if !bn254.g1_is_on_curve(&pt) {
                return Err(VaultError::InvalidVerificationKey);
            }
        }

        let cfg = VaultConfig {
            owner,
            token,
            inactivity_secs,
            last_heartbeat: env.ledger().timestamp(),
            heartbeat_nonce: 0,
            passkey_pk,
            beneficiary_root: BytesN::from_array(&env, &[0u8; 32]),
            root_sealed: false,
            estate_unlocked: false,
            unlocked_snapshot_balance: 0,
            claimed_bps: 0,
            remaining_snapshot: Some(0),
            registry,
            yield_adapter: None,
            guardian_delay_secs: None,
            owner_pinned: Some(false),
            guardian: None,
            hold_secs: None,
        };

        env.storage().instance().set(&DataKey::VerificationKey, &vk);
        save_config(&env, &cfg);
        Ok(())
    }

    /// Returns 2 to prove live CAP-85 fleet upgrade from V1 -> V2.
    pub fn version(_env: Env) -> u32 {
        2
    }

    pub fn renew_ttl(env: Env) {
        let target = env.storage().max_ttl().min(INSTANCE_TTL_EXTEND);
        env.storage().instance().extend_ttl(target, target);
    }

    /// Only the configured owner can recover late transfers after all shares settle.
    pub fn recover_surplus(env: Env) -> Result<i128, VaultError> {
        let cfg = load_config(&env);
        if cfg.claimed_bps != MAX_BPS || cfg.remaining_snapshot.unwrap_or(0) != 0 {
            return Err(VaultError::SettlementIncomplete);
        }
        cfg.owner.require_auth();
        let token = token::Client::new(&env, &cfg.token);
        let vault = env.current_contract_address();
        let amount = token.balance(&vault);
        if amount > 0 {
            token.transfer(&vault, &cfg.owner, &amount);
        }
        Ok(amount)
    }

    pub fn get_config(env: Env) -> VaultConfig {
        load_config(&env)
    }

    pub fn is_unlocked_by_time(env: Env) -> bool {
        let cfg = load_config(&env);
        env.ledger().timestamp() >= effective_unlock_at(&cfg)
    }

    pub fn seconds_until_unlock(env: Env) -> u64 {
        let cfg = load_config(&env);
        effective_unlock_at(&cfg).saturating_sub(env.ledger().timestamp())
    }

    pub fn is_nullifier_spent(env: Env, nullifier: BytesN<32>) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::Nullifier(nullifier))
    }

    pub fn claim_message(
        env: Env,
        recipient: Address,
        nullifier: BytesN<32>,
        share_bps: u32,
    ) -> Bytes {
        build_claim_message(&env, &recipient, &nullifier, share_bps)
    }

    pub fn heartbeat_digest(env: Env) -> BytesN<32> {
        let cfg = load_config(&env);
        build_heartbeat_digest(&env, cfg.heartbeat_nonce).to_bytes()
    }

    pub fn set_guardian(env: Env, guardian: Option<Address>) -> Result<(), VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        if guardian.as_ref() == Some(&cfg.owner) {
            return Err(VaultError::GuardianUnavailable);
        }
        cfg.guardian = guardian;
        // Revoking a hold cancels its duration but cannot grant a second hold
        // in the same check-in period.
        cfg.hold_secs = cfg.hold_secs.map(|_| 0);
        save_config(&env, &cfg);
        Ok(())
    }

    pub fn emergency_hold(env: Env, seconds: u64) -> Result<(), VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        if !cfg.root_sealed {
            return Err(VaultError::BeneficiariesNotSealed);
        }
        let guardian = cfg.guardian.as_ref().ok_or(VaultError::GuardianUnavailable)?;
        guardian.require_auth();
        if !(1..=604_800).contains(&seconds)
            || cfg.hold_secs.is_some()
            || effective_unlock_at(&cfg).saturating_add(seconds) <= env.ledger().timestamp()
        {
            return Err(VaultError::InvalidHold);
        }
        cfg.hold_secs = Some(seconds);
        save_config(&env, &cfg);
        Ok(())
    }

    /// New V2 feature: owner configures an optional guardian grace delay on top of inactivity_secs.
    pub fn set_guardian_delay(env: Env, delay_secs: u64) -> Result<(), VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        cfg.guardian_delay_secs = Some(delay_secs);
        save_config(&env, &cfg);
        Ok(())
    }

    /// Owner opts out of shared CAP-85 fleet upgrades by pinning this vault to a fixed Wasm hash.
    pub fn pin_to_wasm(env: Env, wasm_hash: BytesN<32>) -> Result<(), VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        cfg.owner_pinned = Some(true);
        save_config(&env, &cfg);
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(wasm_hash));
        Ok(())
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<i128, VaultError> {
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        let cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }

        from.require_auth();
        let token_client = token::Client::new(&env, &cfg.token);
        let self_addr = env.current_contract_address();
        token_client.transfer(&from, &self_addr, &amount);
        Ok(token_client.balance(&self_addr))
    }

    pub fn withdraw(env: Env, to: Address, amount: i128) -> Result<i128, VaultError> {
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();

        let token_client = token::Client::new(&env, &cfg.token);
        let self_addr = env.current_contract_address();
        let bal = token_client.balance(&self_addr);
        if amount > bal {
            return Err(VaultError::InsufficientVaultBalance);
        }

        cfg.hold_secs = None;
        cfg.last_heartbeat = env.ledger().timestamp();
        cfg.heartbeat_nonce = cfg.heartbeat_nonce.saturating_add(1);
        save_config(&env, &cfg);

        token_client.transfer(&self_addr, &to, &amount);
        Ok(token_client.balance(&self_addr))
    }

    pub fn seal_beneficiaries(env: Env, beneficiary_root: BytesN<32>) -> Result<(), VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();

        if beneficiary_root == BytesN::from_array(&env, &[0u8; 32]) {
            return Err(VaultError::InvalidMerkleRoot);
        }

        let now = env.ledger().timestamp();
        cfg.beneficiary_root = beneficiary_root.clone();
        cfg.root_sealed = true;
        cfg.hold_secs = None;
        cfg.last_heartbeat = now;
        save_config(&env, &cfg);

        BeneficiariesSealedEvent {
            vault: env.current_contract_address(),
            beneficiary_root,
            timestamp: now,
        }
        .publish(&env);

        Ok(())
    }

    pub fn heartbeat(env: Env) -> Result<u64, VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();

        let now = env.ledger().timestamp();
        cfg.hold_secs = None;
        cfg.last_heartbeat = now;
        cfg.heartbeat_nonce = cfg.heartbeat_nonce.saturating_add(1);
        save_config(&env, &cfg);

        HeartbeatEvent {
            vault: env.current_contract_address(),
            timestamp: now,
            nonce: cfg.heartbeat_nonce,
            via_passkey: false,
        }
        .publish(&env);

        Ok(now)
    }

    pub fn heartbeat_passkey(env: Env, signature: BytesN<64>) -> Result<u64, VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        let pk = cfg
            .passkey_pk
            .clone()
            .ok_or(VaultError::PasskeyNotConfigured)?;

        let digest = build_heartbeat_digest(&env, cfg.heartbeat_nonce);
        env.crypto().secp256r1_verify(&pk, &digest, &signature);

        let now = env.ledger().timestamp();
        cfg.hold_secs = None;
        cfg.last_heartbeat = now;
        cfg.heartbeat_nonce = cfg.heartbeat_nonce.saturating_add(1);
        save_config(&env, &cfg);

        HeartbeatEvent {
            vault: env.current_contract_address(),
            timestamp: now,
            nonce: cfg.heartbeat_nonce,
            via_passkey: true,
        }
        .publish(&env);

        Ok(now)
    }

    pub fn set_passkey(env: Env, passkey_pk: Option<BytesN<65>>) -> Result<(), VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        cfg.passkey_pk = passkey_pk;
        save_config(&env, &cfg);
        Ok(())
    }

    pub fn set_inactivity_secs(env: Env, new_inactivity_secs: u64) -> Result<(), VaultError> {
        if new_inactivity_secs == 0 {
            return Err(VaultError::InvalidInactivityPeriod);
        }
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        cfg.inactivity_secs = new_inactivity_secs;
        cfg.hold_secs = None;
        cfg.last_heartbeat = env.ledger().timestamp();
        save_config(&env, &cfg);
        Ok(())
    }

    pub fn set_yield_adapter(env: Env, adapter: Option<Address>) -> Result<(), VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        if let Some(ref existing) = cfg.yield_adapter {
            let self_addr = env.current_contract_address();
            if BlendPoolClient::new(&env, existing).position_balance(&self_addr) > 0 {
                return Err(VaultError::YieldPositionActive);
            }
        }
        cfg.yield_adapter = adapter;
        save_config(&env, &cfg);
        Ok(())
    }

    pub fn supply_to_yield(env: Env, amount: i128) -> Result<i128, VaultError> {
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        let adapter = cfg
            .yield_adapter
            .clone()
            .ok_or(VaultError::YieldAdapterNotConfigured)?;

        let self_addr = env.current_contract_address();
        let token_client = token::Client::new(&env, &cfg.token);
        if amount > token_client.balance(&self_addr) {
            return Err(VaultError::InsufficientVaultBalance);
        }

        let pool = BlendPoolClient::new(&env, &adapter);
        let reqs = vec![
            &env,
            BlendRequest {
                request_type: BLEND_REQUEST_SUPPLY,
                address: cfg.token.clone(),
                amount,
            },
        ];
        env.authorize_as_current_contract(vec![
            &env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: cfg.token.clone(),
                    fn_name: Symbol::new(&env, "transfer"),
                    args: (self_addr.clone(), adapter.clone(), amount).into_val(&env),
                },
                sub_invocations: vec![&env],
            }),
        ]);
        pool.submit(&self_addr, &self_addr, &self_addr, &reqs);

        cfg.hold_secs = None;
        cfg.last_heartbeat = env.ledger().timestamp();
        save_config(&env, &cfg);
        Ok(pool.position_balance(&self_addr))
    }

    pub fn recall_from_yield(env: Env, amount: i128) -> Result<i128, VaultError> {
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        let adapter = cfg
            .yield_adapter
            .clone()
            .ok_or(VaultError::YieldAdapterNotConfigured)?;

        let self_addr = env.current_contract_address();
        let pool = BlendPoolClient::new(&env, &adapter);
        let reqs = vec![
            &env,
            BlendRequest {
                request_type: BLEND_REQUEST_WITHDRAW,
                address: cfg.token.clone(),
                amount,
            },
        ];
        pool.submit(&self_addr, &self_addr, &self_addr, &reqs);

        cfg.hold_secs = None;
        cfg.last_heartbeat = env.ledger().timestamp();
        save_config(&env, &cfg);
        Ok(token::Client::new(&env, &cfg.token).balance(&self_addr))
    }

    pub fn total_estate_value(env: Env) -> i128 {
        let cfg = load_config(&env);
        let self_addr = env.current_contract_address();
        let liquid = token::Client::new(&env, &cfg.token).balance(&self_addr);
        let deployed = match cfg.yield_adapter {
            Some(adapter) => BlendPoolClient::new(&env, &adapter).position_balance(&self_addr),
            None => 0,
        };
        liquid.saturating_add(deployed)
    }

    pub fn claim_estate(
        env: Env,
        recipient: Address,
        share_bps: u32,
        nullifier: BytesN<32>,
        ml_dsa_pk: BytesN<1952>,
        ml_dsa_sig: BytesN<3309>,
        proof: Groth16Proof,
    ) -> Result<i128, VaultError> {
        let mut cfg = load_config(&env);

        if !cfg.root_sealed {
            return Err(VaultError::BeneficiariesNotSealed);
        }
        if share_bps == 0 || share_bps > MAX_BPS {
            return Err(VaultError::InvalidShareBps);
        }
        if env.ledger().timestamp() < effective_unlock_at(&cfg) {
            return Err(VaultError::VaultStillActive);
        }

        let nullifier_key = DataKey::Nullifier(nullifier.clone());
        if env.storage().persistent().has(&nullifier_key) {
            return Err(VaultError::NullifierAlreadySpent);
        }
        let new_claimed_bps = cfg
            .claimed_bps
            .checked_add(share_bps)
            .ok_or(VaultError::ShareBudgetExceeded)?;
        if new_claimed_bps > MAX_BPS {
            return Err(VaultError::ShareBudgetExceeded);
        }

        let (pk_hash_hi, pk_hash_lo) = sha256_to_bn254_limbs(&env, &ml_dsa_pk);
        let pub_inputs = vec![
            &env,
            Bn254Fr::from_bytes(cfg.beneficiary_root.clone()),
            Bn254Fr::from_bytes(nullifier.clone()),
            pk_hash_hi,
            pk_hash_lo,
            Bn254Fr::from_u256(U256::from_u32(&env, share_bps)),
        ];

        let vk: VerificationKey = env
            .storage()
            .instance()
            .get(&DataKey::VerificationKey)
            .expect("missing verification key");

        let zk_ok = verify_groth16(&env, &vk, &proof, &pub_inputs)
            .map_err(|_| VaultError::InvalidZkProof)?;
        if !zk_ok {
            return Err(VaultError::InvalidZkProof);
        }

        let msg = build_claim_message(&env, &recipient, &nullifier, share_bps);
        let ctx = Bytes::from_slice(&env, ML_DSA_CLAIM_CONTEXT);
        env.crypto()
            .ml_dsa_65_verify(&ml_dsa_pk, &msg, &ml_dsa_sig, &ctx);

        env.storage().persistent().set(&nullifier_key, &true);
        env.storage().persistent().extend_ttl(
            &nullifier_key,
            PERSISTENT_TTL_THRESHOLD,
            PERSISTENT_TTL_EXTEND,
        );

        let token_client = token::Client::new(&env, &cfg.token);
        let self_addr = env.current_contract_address();

        if !cfg.estate_unlocked {
            if let Some(ref adapter) = cfg.yield_adapter {
                let pool = BlendPoolClient::new(&env, adapter);
                let yield_bal = pool.position_balance(&self_addr);
                if yield_bal > 0 {
                    let reqs = vec![
                        &env,
                        BlendRequest {
                            request_type: BLEND_REQUEST_WITHDRAW,
                            address: cfg.token.clone(),
                            amount: yield_bal,
                        },
                    ];
                    pool.submit(&self_addr, &self_addr, &self_addr, &reqs);
                }
            }
            cfg.estate_unlocked = true;
            cfg.unlocked_snapshot_balance = token_client.balance(&self_addr);
        }

        if recipient == self_addr {
            return Err(VaultError::InvalidAmount);
        }
        let payout = cfg.settle_share(share_bps, new_claimed_bps, token_client.balance(&self_addr))?;
        save_config(&env, &cfg);

        token_client.transfer(&self_addr, &recipient, &payout);

        EstateClaimedEvent {
            vault: self_addr,
            recipient,
            nullifier,
            share_bps,
            payout,
            claimed_bps_total: new_claimed_bps,
        }
        .publish(&env);

        Ok(payout)
    }
}

#[cfg(test)]
const EXPECTED_VERSION: u32 = 2;
#[cfg(test)]
use self::{AeonVaultV2 as AeonVault, AeonVaultV2Client as AeonVaultClient};
#[cfg(test)]
#[path = "../../aeon-vault/src/test.rs"]
mod test;

#[cfg(test)]
mod guardian_tests {
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger as _};

    #[test]
    fn only_the_guardian_can_hold_once_per_owner_check_in() {
        let env = Env::default();
        let (vault, owner, root) = super::test::guardian_fixture(&env);
        let guardian = Address::generate(&env);
        vault.seal_beneficiaries(&root);
        assert_eq!(vault.try_set_guardian(&Some(owner.clone())), Err(Ok(VaultError::GuardianUnavailable)));
        assert_eq!(vault.try_emergency_hold(&60), Err(Ok(VaultError::GuardianUnavailable)));
        vault.set_guardian(&Some(guardian.clone()));
        assert_eq!(env.auths()[0].0, owner);
        assert_eq!(vault.try_emergency_hold(&0), Err(Ok(VaultError::InvalidHold)));
        assert_eq!(vault.try_emergency_hold(&604_801), Err(Ok(VaultError::InvalidHold)));
        vault.emergency_hold(&604_800);
        assert_eq!(env.auths()[0].0, guardian);
        assert_eq!(vault.seconds_until_unlock(), 604_860);
        assert_eq!(vault.try_emergency_hold(&1), Err(Ok(VaultError::InvalidHold)));
        vault.set_guardian(&None);
        assert_eq!(vault.seconds_until_unlock(), 60);
        vault.set_guardian(&Some(guardian));
        assert_eq!(vault.try_emergency_hold(&1), Err(Ok(VaultError::InvalidHold)));
        vault.heartbeat();
        vault.emergency_hold(&60);
        assert_eq!(vault.seconds_until_unlock(), 120);
        env.ledger().with_mut(|l| l.timestamp += 120);
        assert!(vault.is_unlocked_by_time());
        assert_eq!(vault.try_emergency_hold(&60), Err(Ok(VaultError::InvalidHold)));
    }
}
