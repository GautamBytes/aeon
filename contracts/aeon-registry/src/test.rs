extern crate std;

use super::*;
use aeon_groth16_verifier::{Groth16Proof, VerificationKey};
use aeon_vault::AeonVaultClient;
use aeon_vault_v2::AeonVaultV2Client;
use ml_dsa::{MlDsa65, SigningKey};
use serde::Deserialize;
use soroban_sdk::{
    crypto::bn254::{Bn254G1Affine, Bn254G2Affine},
    testutils::{Address as _, Ledger as _},
    token, BytesN, Env, String, Vec,
};
use std::string::String as StdString;
use std::vec::Vec as StdVec;

const VAULT_V1_WASM: &[u8] =
    include_bytes!("../../../target/wasm32v1-none/release/aeon_vault.wasm");
const VAULT_V2_WASM: &[u8] =
    include_bytes!("../../../target/wasm32v1-none/release/aeon_vault_v2.wasm");

#[derive(Deserialize)]
struct JsonVk {
    alpha_g1: StdString,
    beta_g2: StdString,
    gamma_g2: StdString,
    delta_g2: StdString,
    ic: StdVec<StdString>,
}

#[derive(Deserialize)]
struct JsonProof {
    a: StdString,
    b: StdString,
    c: StdString,
}

#[derive(Deserialize)]
struct JsonHeir {
    #[serde(rename = "seedByte")]
    seed_byte: u8,
    #[serde(rename = "shareBps")]
    share_bps: u32,
    #[serde(rename = "nullifierHex")]
    nullifier_hex: StdString,
    proof: JsonProof,
}

#[derive(Deserialize)]
struct E2eFixture {
    #[serde(rename = "merkleRootHex")]
    merkle_root_hex: StdString,
    vk: JsonVk,
    heirs: StdVec<JsonHeir>,
}

fn decode_g1(env: &Env, s: &str) -> Bn254G1Affine {
    let arr: [u8; 64] = hex::decode(s).unwrap().try_into().unwrap();
    Bn254G1Affine::from_bytes(BytesN::from_array(env, &arr))
}

fn decode_g2(env: &Env, s: &str) -> Bn254G2Affine {
    let arr: [u8; 128] = hex::decode(s).unwrap().try_into().unwrap();
    Bn254G2Affine::from_bytes(BytesN::from_array(env, &arr))
}

fn decode_32(env: &Env, s: &str) -> BytesN<32> {
    let arr: [u8; 32] = hex::decode(s).unwrap().try_into().unwrap();
    BytesN::from_array(env, &arr)
}

fn load_fixture(env: &Env) -> (E2eFixture, VerificationKey, BytesN<32>) {
    const RAW: &str = include_str!("../../../circuits/artifacts/e2e_3heirs_vector.json");
    let fx: E2eFixture = serde_json::from_str(RAW).unwrap();
    let mut ic = Vec::new(env);
    for item in &fx.vk.ic {
        ic.push_back(decode_g1(env, item));
    }
    let vk = VerificationKey {
        alpha_g1: decode_g1(env, &fx.vk.alpha_g1),
        beta_g2: decode_g2(env, &fx.vk.beta_g2),
        gamma_g2: decode_g2(env, &fx.vk.gamma_g2),
        delta_g2: decode_g2(env, &fx.vk.delta_g2),
        ic,
    };
    let root = decode_32(env, &fx.merkle_root_hex);
    (fx, vk, root)
}

#[test]
fn test_cap85_governed_fleet_upgrade_cap86_zero_migration_and_rollback() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = 1_800_000_000;
        l.sequence_number = 100;
    });

    let admin = Address::generate(&env);
    let guardian = Address::generate(&env);
    let timelock_secs = 3_600u64; // 1 hour timelock

    let reg_id = env.register(AeonRegistry, (admin.clone(), guardian.clone(), timelock_secs));
    let reg = AeonRegistryClient::new(&env, &reg_id);

    // Upload real compiled V1 and V2 WASMs
    let v1_hash = env.deployer().upload_contract_wasm(VAULT_V1_WASM);
    let v2_hash = env.deployer().upload_contract_wasm(VAULT_V2_WASM);
    let tag = String::from_str(&env, "aeon-vault-stable");
    reg.register_track(&tag, &v1_hash);
    assert_eq!(reg.current_wasm(&tag), Some(v1_hash.clone()));

    // Setup SAC token & deploy TWO fleet vaults via CAP-85 ExternalRef
    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac.address();
    let token_client = token::Client::new(&env, &token_id);
    let sac_admin = token::StellarAssetClient::new(&env, &token_id);

    let (fx, vk, root) = load_fixture(&env);
    let owner_a = Address::generate(&env);
    let owner_b = Address::generate(&env);

    let vault_a_id = reg.deploy_vault(
        &BytesN::from_array(&env, &[0xA1; 32]),
        &tag,
        &owner_a,
        &token_id,
        &60,
        &vk,
        &None,
    );
    let vault_b_id = reg.deploy_vault(
        &BytesN::from_array(&env, &[0xB2; 32]),
        &tag,
        &owner_b,
        &token_id,
        &60,
        &vk,
        &None,
    );
    assert_eq!(reg.vault_count(), 2);

    // Fund vault A in V1 and seal hidden beneficiary root
    let vault_a_v1 = AeonVaultClient::new(&env, &vault_a_id);
    let vault_b_v1 = AeonVaultClient::new(&env, &vault_b_id);
    assert_eq!(vault_a_v1.version(), 1);
    assert_eq!(vault_b_v1.version(), 1);

    sac_admin.mint(&owner_a, &5_000_000);
    vault_a_v1.deposit(&owner_a, &5_000_000);
    vault_a_v1.seal_beneficiaries(&root);

    // Owner B exercises sovereignty opt-out: pins Vault B to fixed V1 WASM!
    vault_b_v1.pin_to_wasm(&v1_hash);

    // 1. Admin proposes V2 upgrade; premature execution must fail
    reg.propose_upgrade(&tag, &v2_hash);
    assert_eq!(
        reg.try_execute_upgrade(&tag),
        Err(Ok(RegistryError::TimelockNotElapsed))
    );

    // 2. Guardian vetoes the first proposal; execution after timelock must fail
    reg.veto_upgrade(&tag);
    env.ledger().with_mut(|l| l.timestamp += timelock_secs + 10);
    assert_eq!(
        reg.try_execute_upgrade(&tag),
        Err(Ok(RegistryError::UpgradeVetoed))
    );

    // 3. Re-propose V2 upgrade, wait timelock, and execute ONE atomic CAP-85 fleet upgrade!
    reg.propose_upgrade(&tag, &v2_hash);
    env.ledger().with_mut(|l| l.timestamp += timelock_secs + 1);
    let executed = reg.execute_upgrade(&tag);
    assert_eq!(executed, v2_hash);

    // Vault A (tracking CAP-85 ExternalRef) is IMMEDIATELY V2 in 1 ledger!
    let vault_a_v2 = AeonVaultV2Client::new(&env, &vault_a_id);
    assert_eq!(vault_a_v2.version(), 2);

    // Vault B (owner opted out & pinned!) STAYS V1 — proving non-custodial user sovereignty!
    assert_eq!(vault_b_v1.version(), 1);

    // CAP-86 ZERO-MIGRATION SPARSE UNPACKING PROOF:
    // Reading Vault A's V1 storage directly through V2 preserves 100% of V1 fields
    // and cleanly unpacks new Option<T> fields as None!
    let cfg_v2 = vault_a_v2.get_config();
    assert_eq!(cfg_v2.owner, owner_a);
    assert_eq!(cfg_v2.beneficiary_root, root);
    assert!(cfg_v2.root_sealed);
    assert_eq!(cfg_v2.guardian_delay_secs, None);
    assert_eq!(cfg_v2.owner_pinned, None);
    assert_eq!(cfg_v2.guardian, None);
    assert_eq!(cfg_v2.hold_secs, None);
    vault_a_v2.renew_ttl();

    // Activate new V2 feature: 30s guardian grace delay on top of 60s inactivity_secs = 90s total!
    vault_a_v2.heartbeat();
    vault_a_v2.set_guardian_delay(&30);
    assert_eq!(vault_a_v2.get_config().guardian_delay_secs, Some(30));

    // At +65s (past V1's 60s, but inside V2's 90s), vault is STILL protected!
    env.ledger().with_mut(|l| l.timestamp += 65);
    assert!(!vault_a_v2.is_unlocked_by_time());
    assert_eq!(vault_a_v2.seconds_until_unlock(), 25);

    let contact = Address::generate(&env);
    vault_a_v2.set_guardian(&Some(contact.clone()));
    vault_a_v2.emergency_hold(&120);
    assert_eq!(vault_a_v2.seconds_until_unlock(), 145);
    vault_a_v2.set_guardian(&None);
    assert_eq!(vault_a_v2.seconds_until_unlock(), 25);

    // At +90s total, Heir #1 (Alice, 60%) executes a REAL BN254 Groth16 + ML-DSA-65 claim on V2!
    env.ledger().with_mut(|l| l.timestamp += 25);
    assert!(vault_a_v2.is_unlocked_by_time());

    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    let seed = [h1.seed_byte; 32].into();
    let sk = SigningKey::<MlDsa65>::from_seed(&seed);
    let pk_arr: [u8; 1952] = sk.as_ref().encode().as_slice().try_into().unwrap();
    let msg_bytes = vault_a_v2.claim_message(&alice, &n1, &h1.share_bps);
    let mut msg_buf = std::vec![0u8; msg_bytes.len() as usize];
    msg_bytes.copy_into_slice(&mut msg_buf);
    let sig = sk
        .expanded_key()
        .sign_deterministic(&msg_buf, aeon_vault_v2::ML_DSA_CLAIM_CONTEXT)
        .unwrap();
    let sig_arr: [u8; 3309] = sig.encode().as_slice().try_into().unwrap();
    let proof = Groth16Proof {
        a: decode_g1(&env, &h1.proof.a),
        b: decode_g2(&env, &h1.proof.b),
        c: decode_g1(&env, &h1.proof.c),
    };

    let payout = vault_a_v2.claim_estate(
        &alice,
        &h1.share_bps,
        &n1,
        &BytesN::from_array(&env, &pk_arr),
        &BytesN::from_array(&env, &sig_arr),
        &proof,
    );
    assert_eq!(payout, 3_000_000);
    assert_eq!(token_client.balance(&alice), 3_000_000);

    assert_eq!(vault_a_v2.try_set_guardian(&Some(contact)), Err(Ok(aeon_vault_v2::VaultError::EstateAlreadyUnlocked)));
    assert_eq!(vault_a_v2.try_emergency_hold(&120), Err(Ok(aeon_vault_v2::VaultError::EstateAlreadyUnlocked)));

    // 4. Guardian triggers instant 1-tx atomic ROLLBACK back to V1!
    let rolled = reg.rollback(&tag);
    assert_eq!(rolled, v1_hash);
    assert_eq!(vault_a_v1.version(), 1);
    // CAP-86 reverse compatibility: V1 safely ignores extra V2 fields when reading back!
    assert_eq!(vault_a_v1.get_config().claimed_bps, 6_000);

    // 5. Permissionless TTL refresh succeeds
    reg.bump_ref_ttl(&tag);
}

#[test]
fn test_adversarial_register_track_cannot_bypass_timelock() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let guardian = Address::generate(&env);
    let reg_id = env.register(AeonRegistry, (admin, guardian, 3_600u64));
    let reg = AeonRegistryClient::new(&env, &reg_id);

    let v1_hash = env.deployer().upload_contract_wasm(VAULT_V1_WASM);
    let v2_hash = env.deployer().upload_contract_wasm(VAULT_V2_WASM);
    let tag = String::from_str(&env, "aeon-vault-stable");
    let missing = String::from_str(&env, "nonexistent-track");

    // Register initial track
    reg.register_track(&tag, &v1_hash);

    // Attempting to overwrite an existing track via register_track MUST fail (cannot bypass timelock!)
    assert_eq!(
        reg.try_register_track(&tag, &v2_hash),
        Err(Ok(RegistryError::TrackAlreadyExists))
    );
    assert_eq!(reg.current_wasm(&tag), Some(v1_hash));

    // Missing track checks fail closed
    assert_eq!(
        reg.try_propose_upgrade(&missing, &v2_hash),
        Err(Ok(RegistryError::TrackNotFound))
    );
    assert_eq!(
        reg.try_bump_ref_ttl(&missing),
        Err(Ok(RegistryError::TrackNotFound))
    );
    assert_eq!(
        reg.try_veto_upgrade(&tag),
        Err(Ok(RegistryError::NoPendingUpgrade))
    );
    assert_eq!(
        reg.try_rollback(&tag),
        Err(Ok(RegistryError::NoRollbackTarget))
    );
}

#[test]
#[should_panic]
fn test_adversarial_unauthorized_register_track_rejected() {
    let env = Env::default();
    // Deliberately do NOT mock auths
    let admin = Address::generate(&env);
    let guardian = Address::generate(&env);
    let reg_id = env.register(AeonRegistry, (admin, guardian, 3_600u64));
    let reg = AeonRegistryClient::new(&env, &reg_id);

    let v1_hash = env.deployer().upload_contract_wasm(VAULT_V1_WASM);
    let tag = String::from_str(&env, "aeon-vault-stable");
    reg.register_track(&tag, &v1_hash);
}
