#![no_std]
use aeon_groth16_verifier::VerificationKey;
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, BytesN,
    ContractExecutable, ContractExecutableRef, Env, String,
};

const INSTANCE_TTL_THRESHOLD: u32 = 17_280;
const INSTANCE_TTL_EXTEND: u32 = 518_400;
const REF_TTL_THRESHOLD: u32 = 17_280;
const REF_TTL_EXTEND: u32 = 518_400;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RegistryKey {
    Config,
    PreviousHash(String),
    PendingUpgrade(String),
    VaultCount,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RegistryConfig {
    pub admin: Address,
    pub guardian: Address,
    pub timelock_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PendingUpgrade {
    pub tag: String,
    pub new_wasm_hash: BytesN<32>,
    pub proposed_at: u64,
    pub execute_after: u64,
    pub vetoed: bool,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RegistryError {
    TrackNotFound = 1,
    NoPendingUpgrade = 2,
    UpgradeVetoed = 3,
    TimelockNotElapsed = 4,
    NoRollbackTarget = 5,
    TrackAlreadyExists = 6,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UpgradeProposedEvent {
    #[topic]
    pub tag: String,
    pub new_wasm_hash: BytesN<32>,
    pub execute_after: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FleetUpgradedEvent {
    #[topic]
    pub tag: String,
    pub old_wasm_hash: BytesN<32>,
    pub new_wasm_hash: BytesN<32>,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultDeployedEvent {
    #[topic]
    pub vault: Address,
    #[topic]
    pub owner: Address,
    pub tag: String,
}

fn load_cfg(env: &Env) -> RegistryConfig {
    env.storage()
        .instance()
        .get(&RegistryKey::Config)
        .expect("registry not initialized")
}

#[contract]
pub struct AeonRegistry;

#[contractimpl]
impl AeonRegistry {
    /// Initializes the governed CAP-85 fleet registry with separate admin and veto guardian.
    pub fn __constructor(env: Env, admin: Address, guardian: Address, timelock_secs: u64) {
        let cfg = RegistryConfig {
            admin,
            guardian,
            timelock_secs,
        };
        env.storage().instance().set(&RegistryKey::Config, &cfg);
        env.storage().instance().set(&RegistryKey::VaultCount, &0u64);
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
    }

    pub fn get_config(env: Env) -> RegistryConfig {
        load_cfg(&env)
    }

    pub fn vault_count(env: Env) -> u64 {
        env.storage()
            .instance()
            .get(&RegistryKey::VaultCount)
            .unwrap_or(0)
    }

    /// Registers a new release track (e.g., "aeon-vault-stable", "aeon-vault-canary") pointing to initial Wasm.
    /// Existing tracks cannot be overwritten here; they must go through timelocked `propose_upgrade` -> `execute_upgrade`.
    pub fn register_track(
        env: Env,
        tag: String,
        initial_wasm_hash: BytesN<32>,
    ) -> Result<(), RegistryError> {
        let cfg = load_cfg(&env);
        cfg.admin.require_auth();

        if env.executable_refs().has(&tag) {
            return Err(RegistryError::TrackAlreadyExists);
        }

        env.executable_refs().set(&tag, &initial_wasm_hash);
        env.executable_refs()
            .extend_ttl(&tag, REF_TTL_THRESHOLD, REF_TTL_EXTEND);
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
        Ok(())
    }

    /// Returns the currently active Wasm hash for a CAP-85 track tag.
    pub fn current_wasm(env: Env, tag: String) -> Option<BytesN<32>> {
        env.executable_refs().get(&tag)
    }

    /// Returns any pending upgrade proposal for a track tag.
    pub fn pending_upgrade(env: Env, tag: String) -> Option<PendingUpgrade> {
        env.storage()
            .persistent()
            .get(&RegistryKey::PendingUpgrade(tag))
    }

    /// Admin proposes a timelocked CAP-85 fleet upgrade for `tag`.
    pub fn propose_upgrade(
        env: Env,
        tag: String,
        new_wasm_hash: BytesN<32>,
    ) -> Result<PendingUpgrade, RegistryError> {
        let cfg = load_cfg(&env);
        cfg.admin.require_auth();

        if !env.executable_refs().has(&tag) {
            return Err(RegistryError::TrackNotFound);
        }

        let now = env.ledger().timestamp();
        let execute_after = now.saturating_add(cfg.timelock_secs);
        let proposal = PendingUpgrade {
            tag: tag.clone(),
            new_wasm_hash: new_wasm_hash.clone(),
            proposed_at: now,
            execute_after,
            vetoed: false,
        };

        let key = RegistryKey::PendingUpgrade(tag.clone());
        env.storage().persistent().set(&key, &proposal);
        env.storage()
            .persistent()
            .extend_ttl(&key, REF_TTL_THRESHOLD, REF_TTL_EXTEND);

        UpgradeProposedEvent {
            tag,
            new_wasm_hash,
            execute_after,
        }
        .publish(&env);

        Ok(proposal)
    }

    /// Independent guardian vetoes a pending upgrade before the timelock elapses.
    pub fn veto_upgrade(env: Env, tag: String) -> Result<(), RegistryError> {
        let cfg = load_cfg(&env);
        cfg.guardian.require_auth();

        let key = RegistryKey::PendingUpgrade(tag);
        let mut proposal: PendingUpgrade = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RegistryError::NoPendingUpgrade)?;

        proposal.vetoed = true;
        env.storage().persistent().set(&key, &proposal);
        Ok(())
    }

    /// Executes an approved CAP-85 upgrade once the timelock elapses — atomically upgrading
    /// EVERY non-pinned vault bound to `tag` in a single ledger!
    pub fn execute_upgrade(env: Env, tag: String) -> Result<BytesN<32>, RegistryError> {
        let key = RegistryKey::PendingUpgrade(tag.clone());
        let proposal: PendingUpgrade = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(RegistryError::NoPendingUpgrade)?;

        if proposal.vetoed {
            return Err(RegistryError::UpgradeVetoed);
        }
        let now = env.ledger().timestamp();
        if now < proposal.execute_after {
            return Err(RegistryError::TimelockNotElapsed);
        }

        let old_hash = env
            .executable_refs()
            .get(&tag)
            .ok_or(RegistryError::TrackNotFound)?;

        // Save previous Wasm hash for 1-tx emergency rollback
        let prev_key = RegistryKey::PreviousHash(tag.clone());
        env.storage().persistent().set(&prev_key, &old_hash);
        env.storage()
            .persistent()
            .extend_ttl(&prev_key, REF_TTL_THRESHOLD, REF_TTL_EXTEND);

        // Atomic CAP-85 fleet pointer switch
        env.executable_refs().set(&tag, &proposal.new_wasm_hash);
        env.executable_refs()
            .extend_ttl(&tag, REF_TTL_THRESHOLD, REF_TTL_EXTEND);
        env.storage().persistent().remove(&key);

        FleetUpgradedEvent {
            tag,
            old_wasm_hash: old_hash,
            new_wasm_hash: proposal.new_wasm_hash.clone(),
            timestamp: now,
        }
        .publish(&env);

        Ok(proposal.new_wasm_hash)
    }

    /// Guardian triggers an instant 1-tx atomic rollback across the entire fleet to the prior Wasm.
    pub fn rollback(env: Env, tag: String) -> Result<BytesN<32>, RegistryError> {
        let cfg = load_cfg(&env);
        cfg.guardian.require_auth();

        let prev_key = RegistryKey::PreviousHash(tag.clone());
        let prev_hash: BytesN<32> = env
            .storage()
            .persistent()
            .get(&prev_key)
            .ok_or(RegistryError::NoRollbackTarget)?;

        let current_hash = env
            .executable_refs()
            .get(&tag)
            .ok_or(RegistryError::TrackNotFound)?;

        env.executable_refs().set(&tag, &prev_hash);
        env.executable_refs()
            .extend_ttl(&tag, REF_TTL_THRESHOLD, REF_TTL_EXTEND);
        env.storage().persistent().set(&prev_key, &current_hash);

        FleetUpgradedEvent {
            tag,
            old_wasm_hash: current_hash,
            new_wasm_hash: prev_hash.clone(),
            timestamp: env.ledger().timestamp(),
        }
        .publish(&env);

        Ok(prev_hash)
    }

    /// Permissionless TTL extension keeping the shared CAP-85 ExternalRef alive against archival.
    pub fn bump_ref_ttl(env: Env, tag: String) -> Result<(), RegistryError> {
        if !env.executable_refs().has(&tag) {
            return Err(RegistryError::TrackNotFound);
        }
        let target = env.storage().max_ttl().min(REF_TTL_EXTEND);
        env.executable_refs().extend_ttl(&tag, target, target);
        env.storage().instance().extend_ttl(target, target);
        let persistent = env.storage().persistent();
        for key in [RegistryKey::PreviousHash(tag.clone()), RegistryKey::PendingUpgrade(tag)] {
            if persistent.has(&key) {
                persistent.extend_ttl(&key, target, target);
            }
        }
        Ok(())
    }

    /// Deploys a new AEON Living Trust vault bound to this registry's CAP-85 `ExternalRef` tag.
    pub fn deploy_vault(
        env: Env,
        salt: BytesN<32>,
        tag: String,
        owner: Address,
        token: Address,
        inactivity_secs: u64,
        vk: VerificationKey,
        passkey_pk: Option<BytesN<65>>,
    ) -> Result<Address, RegistryError> {
        if !env.executable_refs().has(&tag) {
            return Err(RegistryError::TrackNotFound);
        }

        let self_addr = env.current_contract_address();
        let executable = ContractExecutable::ExternalRef(ContractExecutableRef {
            owner: self_addr.clone(),
            tag: tag.clone(),
        });

        let vault_addr = env.deployer().with_current_contract(salt).deploy_contract(
            executable,
            (
                owner.clone(),
                token,
                inactivity_secs,
                vk,
                passkey_pk,
                Some(self_addr),
            ),
        );

        let count: u64 = env
            .storage()
            .instance()
            .get(&RegistryKey::VaultCount)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&RegistryKey::VaultCount, &(count + 1));

        VaultDeployedEvent {
            vault: vault_addr.clone(),
            owner,
            tag,
        }
        .publish(&env);

        Ok(vault_addr)
    }
}

#[cfg(test)]
mod test;
