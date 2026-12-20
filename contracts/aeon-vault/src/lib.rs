#![no_std]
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

/// Domain separation context for Protocol 30 CAP-87 ML-DSA-65 heir claim signatures.
pub const ML_DSA_CLAIM_CONTEXT: &[u8] = b"AEON_P30_HEIR_SEAL";
const CLAIM_MSG_PREFIX: &[u8] = b"AEON_CLAIM_V1:";
const HEARTBEAT_MSG_PREFIX: &[u8] = b"AEON_HEARTBEAT_V1:";
const MAX_BPS: u32 = 10_000;
const INSTANCE_TTL_THRESHOLD: u32 = 17_280; // ~1 day
const INSTANCE_TTL_EXTEND: u32 = 518_400;   // ~30 days
const PERSISTENT_TTL_THRESHOLD: u32 = 17_280;
const PERSISTENT_TTL_EXTEND: u32 = 518_400;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Config,
    VerificationKey,
    Nullifier(BytesN<32>),
}

/// Core V1 living-trust configuration stored in instance storage.
/// Designed for Protocol 28 CAP-86 sparse unpacking so V2 can append `Option<T>` fields
/// without migrating existing storage entries.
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
    pub registry: Option<Address>,
    pub yield_adapter: Option<Address>,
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

/// Splits a 32-byte SHA-256 digest into two 128-bit BN254 scalar field elements (zero truncation).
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
pub struct AeonVault;

#[contractimpl]
impl AeonVault {
    /// Atomically initializes an AEON Living Trust vault on deployment.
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
        // AEON circuit has 5 public signals -> vk.ic must contain 6 on-curve G1 points.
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
            registry,
            yield_adapter: None,
        };

        env.storage().instance().set(&DataKey::VerificationKey, &vk);
        save_config(&env, &cfg);
        Ok(())
    }

    /// Returns contract schema/implementation version (1 for V1).
    pub fn version(_env: Env) -> u32 {
        1
    }

    pub fn renew_ttl(env: Env) {
        let target = env.storage().max_ttl().min(INSTANCE_TTL_EXTEND);
        env.storage().instance().extend_ttl(target, target);
    }

    pub fn get_config(env: Env) -> VaultConfig {
        load_config(&env)
    }

    /// Returns true once the whole-second inactivity period has elapsed since the last heartbeat.
    pub fn is_unlocked_by_time(env: Env) -> bool {
        let cfg = load_config(&env);
        let unlock_at = cfg.last_heartbeat.saturating_add(cfg.inactivity_secs);
        env.ledger().timestamp() >= unlock_at
    }

    /// Seconds remaining until beneficiaries may claim (0 if already claimable).
    pub fn seconds_until_unlock(env: Env) -> u64 {
        let cfg = load_config(&env);
        let unlock_at = cfg.last_heartbeat.saturating_add(cfg.inactivity_secs);
        unlock_at.saturating_sub(env.ledger().timestamp())
    }

    /// Returns whether a beneficiary nullifier has already been spent.
    pub fn is_nullifier_spent(env: Env, nullifier: BytesN<32>) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::Nullifier(nullifier))
    }

    /// Canonical message bytes an heir signs with NIST FIPS-204 ML-DSA-65 (context = AEON_P30_HEIR_SEAL).
    pub fn claim_message(
        env: Env,
        recipient: Address,
        nullifier: BytesN<32>,
        share_bps: u32,
    ) -> Bytes {
        build_claim_message(&env, &recipient, &nullifier, share_bps)
    }

    /// Canonical SHA-256 digest the owner signs with secp256r1 passkey for `heartbeat_passkey`.
    pub fn heartbeat_digest(env: Env) -> BytesN<32> {
        let cfg = load_config(&env);
        build_heartbeat_digest(&env, cfg.heartbeat_nonce).to_bytes()
    }

    /// Deposits SEP-41 / SAC tokens into the vault while the estate is still active.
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

    /// Owner withdraws tokens while alive and resets the inactivity timer.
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

        cfg.last_heartbeat = env.ledger().timestamp();
        cfg.heartbeat_nonce = cfg.heartbeat_nonce.saturating_add(1);
        save_config(&env, &cfg);

        token_client.transfer(&self_addr, &to, &amount);
        Ok(token_client.balance(&self_addr))
    }

    /// Owner commits ONLY the 32-byte Poseidon Merkle root of hidden beneficiaries.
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

    /// Standard owner-authorized liveness heartbeat (resets inactivity timer).
    pub fn heartbeat(env: Env) -> Result<u64, VaultError> {
        let mut cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();

        let now = env.ledger().timestamp();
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

    /// Frictionless FaceID/TouchID secp256r1 passkey liveness heartbeat (replay-protected by nonce).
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

    /// Owner updates the secp256r1 passkey used for liveness heartbeats.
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

    /// Owner opts out of shared CAP-85 fleet upgrades by pinning this vault to a fixed Wasm hash.
    pub fn pin_to_wasm(env: Env, wasm_hash: BytesN<32>) -> Result<(), VaultError> {
        let cfg = load_config(&env);
        if cfg.estate_unlocked {
            return Err(VaultError::EstateAlreadyUnlocked);
        }
        cfg.owner.require_auth();
        env.deployer()
            .update_current_contract(ContractExecutable::Wasm(wasm_hash));
        Ok(())
    }

    /// Owner adjusts inactivity timeout while alive.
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
        cfg.last_heartbeat = env.ledger().timestamp();
        save_config(&env, &cfg);
        Ok(())
    }

    /// Configures a Blend v2.1-compatible yield adapter for idle estate USDC.
    /// Rejects detaching or swapping while funds remain deployed in the active yield pool.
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

    /// Supplies idle vault tokens into the configured Blend v2.1-compatible yield pool.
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

        cfg.last_heartbeat = env.ledger().timestamp();
        save_config(&env, &cfg);
        Ok(pool.position_balance(&self_addr))
    }

    /// Recalls tokens (principal + accrued yield) from the yield pool back into the vault.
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

        cfg.last_heartbeat = env.ledger().timestamp();
        save_config(&env, &cfg);
        Ok(token::Client::new(&env, &cfg.token).balance(&self_addr))
    }

    /// Total estate value = liquid vault balance + active Blend yield position (principal + yield).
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

    /// Post-quantum + zero-knowledge heir claim after the owner's inactivity timeout elapses.
    ///
    /// Verifies BOTH:
    /// 1. Protocol 25 native BN254 Groth16 proof of hidden beneficiary membership, exact share_bps,
    ///    nullifier, and full 256-bit binding to `SHA-256(ml_dsa_pk)`.
    /// 2. Protocol 30 CAP-87 native NIST FIPS-204 ML-DSA-65 signature over the canonical claim
    ///    payload binding `(vault, recipient, nullifier, share_bps)` against front-running.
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

        // 1. Validate seal, share range, and inactivity unlock window
        if !cfg.root_sealed {
            return Err(VaultError::BeneficiariesNotSealed);
        }
        if share_bps == 0 || share_bps > MAX_BPS {
            return Err(VaultError::InvalidShareBps);
        }
        let unlock_at = cfg.last_heartbeat.saturating_add(cfg.inactivity_secs);
        if env.ledger().timestamp() < unlock_at {
            return Err(VaultError::VaultStillActive);
        }

        // 2. Nullifier replay & cumulative basis-points cap checks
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

        // 3. Derive 256-bit ML-DSA public key hash limbs on-chain & verify BN254 Groth16 ZK proof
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

        // 4. Verify NIST FIPS-204 ML-DSA-65 signature over canonical recipient-bound claim message
        let msg = build_claim_message(&env, &recipient, &nullifier, share_bps);
        let ctx = Bytes::from_slice(&env, ML_DSA_CLAIM_CONTEXT);
        env.crypto()
            .ml_dsa_65_verify(&ml_dsa_pk, &msg, &ml_dsa_sig, &ctx);

        // 5. Effects before interaction: burn nullifier, snapshot estate balance on first claim
        env.storage().persistent().set(&nullifier_key, &true);
        env.storage().persistent().extend_ttl(
            &nullifier_key,
            PERSISTENT_TTL_THRESHOLD,
            PERSISTENT_TTL_EXTEND,
        );

        let token_client = token::Client::new(&env, &cfg.token);
        let self_addr = env.current_contract_address();

        // On first valid heir claim, automatically unwind any active Blend yield position
        // so principal + accrued yield are included in `unlocked_snapshot_balance`.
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

        let current_bal = token_client.balance(&self_addr);

        // Shares are hidden until claimed. One unit per basis point guarantees
        // that even the smallest legal share is payable, in any claim order.
        if new_claimed_bps == share_bps && cfg.unlocked_snapshot_balance < i128::from(MAX_BPS) {
            return Err(VaultError::PayoutTooSmall);
        }
        let raw_payout = cfg
            .unlocked_snapshot_balance
            .checked_mul(share_bps as i128)
            .ok_or(VaultError::InvalidAmount)?
            / (MAX_BPS as i128);

        // If this claim completes 100% (10,000 bps), sweep any 1-stroop integer rounding dust.
        let payout = if new_claimed_bps == MAX_BPS {
            current_bal
        } else if raw_payout > current_bal {
            current_bal
        } else {
            raw_payout
        };

        if payout <= 0 {
            return Err(VaultError::PayoutTooSmall);
        }
        cfg.claimed_bps = new_claimed_bps;
        save_config(&env, &cfg);

        // 6. Interaction: transfer exact share to recipient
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
const EXPECTED_VERSION: u32 = 1;
#[cfg(test)]
mod test;
