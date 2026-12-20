extern crate std;

use super::*;
use aeon_groth16_verifier::{Groth16Proof, VerificationKey};
use ml_dsa::{MlDsa65, SigningKey};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature as P256Sig, SigningKey as P256Sk};
use serde::Deserialize;
use soroban_sdk::{
    crypto::bn254::{Bn254G1Affine, Bn254G2Affine},
    testutils::{Address as _, Ledger as _},
    token, BytesN, Env, Vec,
};
use std::string::String as StdString;
use std::vec::Vec as StdVec;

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
    #[allow(dead_code)]
    label: StdString,
    #[serde(rename = "seedByte")]
    seed_byte: u8,
    #[serde(rename = "pkHex")]
    pk_hex: StdString,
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

fn decode_g1(env: &Env, hex_str: &str) -> Bn254G1Affine {
    let arr: [u8; 64] = hex::decode(hex_str).unwrap().try_into().unwrap();
    Bn254G1Affine::from_bytes(BytesN::from_array(env, &arr))
}

fn decode_g2(env: &Env, hex_str: &str) -> Bn254G2Affine {
    let arr: [u8; 128] = hex::decode(hex_str).unwrap().try_into().unwrap();
    Bn254G2Affine::from_bytes(BytesN::from_array(env, &arr))
}

fn decode_32(env: &Env, hex_str: &str) -> BytesN<32> {
    let arr: [u8; 32] = hex::decode(hex_str).unwrap().try_into().unwrap();
    BytesN::from_array(env, &arr)
}

fn load_fixture(env: &Env) -> (E2eFixture, VerificationKey, BytesN<32>) {
    const RAW: &str = include_str!("../../../circuits/artifacts/e2e_3heirs_vector.json");
    let fx: E2eFixture = serde_json::from_str(RAW).expect("valid e2e_3heirs_vector.json");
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

fn heir_proof(env: &Env, h: &JsonHeir) -> Groth16Proof {
    Groth16Proof {
        a: decode_g1(env, &h.proof.a),
        b: decode_g2(env, &h.proof.b),
        c: decode_g1(env, &h.proof.c),
    }
}

/// Derives the heir's ML-DSA-65 keypair in Rust and asserts bit-for-bit parity with JS @noble/post-quantum!
fn heir_sign_claim(
    env: &Env,
    client: &AeonVaultClient,
    h: &JsonHeir,
    recipient: &Address,
    nullifier: &BytesN<32>,
    share_bps: u32,
) -> (BytesN<1952>, BytesN<3309>) {
    let seed = [h.seed_byte; 32].into();
    let sk = SigningKey::<MlDsa65>::from_seed(&seed);
    let rust_pk: [u8; 1952] = sk.as_ref().encode().as_slice().try_into().unwrap();
    let js_pk = hex::decode(&h.pk_hex).unwrap();
    assert_eq!(
        rust_pk.as_slice(),
        js_pk.as_slice(),
        "FIPS-204 ML-DSA-65 pubkey mismatch between Rust ml-dsa and JS @noble/post-quantum!"
    );

    let msg_bytes = client.claim_message(recipient, nullifier, &share_bps);
    let mut msg_buf = std::vec![0u8; msg_bytes.len() as usize];
    msg_bytes.copy_into_slice(&mut msg_buf);

    let sig = sk
        .expanded_key()
        .sign_deterministic(&msg_buf, ML_DSA_CLAIM_CONTEXT)
        .expect("ml-dsa-65 sign");
    let sig_arr: [u8; 3309] = sig.encode().as_slice().try_into().unwrap();

    (
        BytesN::from_array(env, &rust_pk),
        BytesN::from_array(env, &sig_arr),
    )
}

fn setup_vault(
    env: &Env,
    inactivity_secs: u64,
    passkey_pk: Option<BytesN<65>>,
) -> (
    AeonVaultClient<'_>,
    Address,
    Address,
    token::Client<'_>,
    token::StellarAssetClient<'_>,
    E2eFixture,
    BytesN<32>,
) {
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = 1_800_000_000;
        l.sequence_number = 100;
    });

    let owner = Address::generate(env);
    let token_admin = Address::generate(env);
    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac.address();
    let token_client = token::Client::new(env, &token_id);
    let sac_admin = token::StellarAssetClient::new(env, &token_id);

    let (fx, vk, root) = load_fixture(env);
    let vault_id = env.register(
        AeonVault,
        (
            owner.clone(),
            token_id.clone(),
            inactivity_secs,
            vk,
            passkey_pk,
            None::<Address>,
        ),
    );
    let client = AeonVaultClient::new(env, &vault_id);

    (client, vault_id, owner, token_client, sac_admin, fx, root)
}

#[test]
fn test_full_3_heir_lifecycle_exact_split_and_zero_dust() {
    let env = Env::default();
    let (client, vault_id, owner, token_client, sac_admin, fx, root) =
        setup_vault(&env, 60, None);

    assert_eq!(client.version(), super::EXPECTED_VERSION);

    // Fund owner and deposit 10,000,001 stroops (non-divisible by 10,000 to verify dust sweep!)
    sac_admin.mint(&owner, &10_000_001);
    let bal = client.deposit(&owner, &10_000_001);
    assert_eq!(bal, 10_000_001);

    // Seal ONLY the 32-byte hidden beneficiary Merkle root
    client.seal_beneficiaries(&root);
    let cfg = client.get_config();
    assert!(cfg.root_sealed);
    assert_eq!(cfg.beneficiary_root, root);

    // Advance 30s -> owner sends heartbeat -> advance 40s (still active because 40 < 60!)
    env.ledger().with_mut(|l| l.timestamp += 30);
    client.heartbeat();
    env.ledger().with_mut(|l| l.timestamp += 40);
    assert!(!client.is_unlocked_by_time());
    assert_eq!(client.seconds_until_unlock(), 20);

    // Advance 20s more -> now 60s since last heartbeat -> estate claimable!
    env.ledger().with_mut(|l| l.timestamp += 20);
    assert!(client.is_unlocked_by_time());
    assert_eq!(client.seconds_until_unlock(), 0);

    // Heir #1: Alice (60% = 6,000,000)
    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, h1.share_bps);
    let p1 = heir_proof(&env, h1);

    env.cost_estimate().budget().reset_default();
    let payout1 = client.claim_estate(&alice, &h1.share_bps, &n1, &pk1, &sig1, &p1);
    let cpu = env.cost_estimate().budget().cpu_instruction_cost();
    let mem = env.cost_estimate().budget().memory_bytes_cost();
    std::println!(
        "Full AeonVault claim_estate (BN254 Groth16 + ML-DSA-65 + transfer) -> CPU: {cpu}, Mem: {mem} bytes"
    );
    assert_eq!(payout1, 6_000_000);
    assert_eq!(token_client.balance(&alice), 6_000_000);
    assert!(client.is_nullifier_spent(&n1));

    // Heir #2: Bob (25% = 2,500,000 — proves snapshot balance prevents proportional decay!)
    let bob = Address::generate(&env);
    let h2 = &fx.heirs[1];
    let n2 = decode_32(&env, &h2.nullifier_hex);
    let (pk2, sig2) = heir_sign_claim(&env, &client, h2, &bob, &n2, h2.share_bps);
    let p2 = heir_proof(&env, h2);
    let payout2 = client.claim_estate(&bob, &h2.share_bps, &n2, &pk2, &sig2, &p2);
    assert_eq!(payout2, 2_500_000);
    assert_eq!(token_client.balance(&bob), 2_500_000);

    // Heir #3: Carol (15% = 1,500,000 + 1 stroop rounding dust = 1,500,001 -> vault empty!)
    let carol = Address::generate(&env);
    let h3 = &fx.heirs[2];
    let n3 = decode_32(&env, &h3.nullifier_hex);
    let (pk3, sig3) = heir_sign_claim(&env, &client, h3, &carol, &n3, h3.share_bps);
    let p3 = heir_proof(&env, h3);
    let payout3 = client.claim_estate(&carol, &h3.share_bps, &n3, &pk3, &sig3, &p3);
    assert_eq!(payout3, 1_500_001);
    assert_eq!(token_client.balance(&carol), 1_500_001);
    assert_eq!(token_client.balance(&vault_id), 0);

    let final_cfg = client.get_config();
    assert!(final_cfg.estate_unlocked);
    assert_eq!(final_cfg.claimed_bps, 10_000);

    // Owner cannot withdraw or heartbeat once estate is unlocked
    assert_eq!(
        client.try_heartbeat(),
        Err(Ok(VaultError::EstateAlreadyUnlocked))
    );
    assert_eq!(
        client.try_withdraw(&owner, &1),
        Err(Ok(VaultError::EstateAlreadyUnlocked))
    );
}

#[test]
fn test_secp256r1_passkey_heartbeat_and_replay_rejection() {
    let env = Env::default();

    // Generate deterministic P-256 passkey keypair (SEC-1 uncompressed 65-byte pubkey)
    let p256_sk = P256Sk::from_bytes((&[0x77u8; 32]).into()).unwrap();
    let p256_vk = p256_sk.verifying_key();
    let encoded_point = p256_vk.to_encoded_point(false);
    let pk_arr: [u8; 65] = encoded_point.as_bytes().try_into().unwrap();
    let pk_bytes = BytesN::from_array(&env, &pk_arr);

    let (client, _, _, _, _, _, _) = setup_vault(&env, 60, Some(pk_bytes));

    // Advance 45 seconds and sign heartbeat_digest with secp256r1 passkey
    env.ledger().with_mut(|l| l.timestamp += 45);
    let digest = client.heartbeat_digest();
    let sig: P256Sig = p256_sk.sign_prehash(&digest.to_array()).unwrap();
    // Normalize to low-S as required by Soroban secp256r1_verify
    let sig_low_s = sig.normalize_s().unwrap_or(sig);
    let sig_raw = sig_low_s.to_bytes();
    let sig_arr: [u8; 64] = sig_raw[..].try_into().unwrap();
    let sig_bytes = BytesN::from_array(&env, &sig_arr);

    let ts = client.heartbeat_passkey(&sig_bytes);
    assert_eq!(ts, 1_800_000_045);
    assert_eq!(client.get_config().heartbeat_nonce, 1);

    // Replaying the exact same passkey signature must fail because nonce incremented!
    assert!(client.try_heartbeat_passkey(&sig_bytes).is_err());
}

#[test]
fn test_attack_premature_claim_rejected() {
    let env = Env::default();
    let (client, _, owner, _, sac_admin, fx, root) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &1_000_000);
    client.deposit(&owner, &1_000_000);
    client.seal_beneficiaries(&root);

    // 59 seconds elapsed (< 60s inactivity TTL)
    env.ledger().with_mut(|l| l.timestamp += 59);
    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, h1.share_bps);
    let p1 = heir_proof(&env, h1);

    assert_eq!(
        client.try_claim_estate(&alice, &h1.share_bps, &n1, &pk1, &sig1, &p1),
        Err(Ok(VaultError::VaultStillActive))
    );
}

#[test]
fn test_attack_double_claim_nullifier_replay_rejected() {
    let env = Env::default();
    let (client, _, owner, _, sac_admin, fx, root) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &1_000_000);
    client.deposit(&owner, &1_000_000);
    client.seal_beneficiaries(&root);

    env.ledger().with_mut(|l| l.timestamp += 60);
    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, h1.share_bps);
    let p1 = heir_proof(&env, h1);

    assert_eq!(
        client.claim_estate(&alice, &h1.share_bps, &n1, &pk1, &sig1, &p1),
        600_000
    );
    // Second claim attempt with same nullifier MUST fail!
    assert_eq!(
        client.try_claim_estate(&alice, &h1.share_bps, &n1, &pk1, &sig1, &p1),
        Err(Ok(VaultError::NullifierAlreadySpent))
    );
}

#[test]
#[should_panic]
fn test_attack_frontrun_recipient_substitution_traps() {
    let env = Env::default();
    let (client, _, owner, _, sac_admin, fx, root) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &1_000_000);
    client.deposit(&owner, &1_000_000);
    client.seal_beneficiaries(&root);

    env.ledger().with_mut(|l| l.timestamp += 60);
    let alice = Address::generate(&env);
    let attacker = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    // Alice signed for `alice`, attacker intercepts and submits `attacker` as recipient
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, h1.share_bps);
    let p1 = heir_proof(&env, h1);

    client.claim_estate(&attacker, &h1.share_bps, &n1, &pk1, &sig1, &p1);
}

#[test]
fn test_attack_forged_share_bps_rejected_by_groth16() {
    let env = Env::default();
    let (client, _, owner, _, sac_admin, fx, root) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &1_000_000);
    client.deposit(&owner, &1_000_000);
    client.seal_beneficiaries(&root);

    env.ledger().with_mut(|l| l.timestamp += 60);
    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    // Alice tries claiming 9000 bps instead of her committed 6000 bps
    let forged_bps = 9000u32;
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, forged_bps);
    let p1 = heir_proof(&env, h1);

    assert_eq!(
        client.try_claim_estate(&alice, &forged_bps, &n1, &pk1, &sig1, &p1),
        Err(Ok(VaultError::InvalidZkProof))
    );
}

#[test]
#[should_panic]
fn test_attack_flipped_ml_dsa_sig_bit_traps() {
    let env = Env::default();
    let (client, _, owner, _, sac_admin, fx, root) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &1_000_000);
    client.deposit(&owner, &1_000_000);
    client.seal_beneficiaries(&root);

    env.ledger().with_mut(|l| l.timestamp += 60);
    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, h1.share_bps);
    let mut bad_sig = sig1.to_array();
    bad_sig[500] ^= 0x01;
    let p1 = heir_proof(&env, h1);

    client.claim_estate(
        &alice,
        &h1.share_bps,
        &n1,
        &pk1,
        &BytesN::from_array(&env, &bad_sig),
        &p1,
    );
}

#[test]
fn test_attack_wrong_ml_dsa_key_rejected_by_groth16() {
    let env = Env::default();
    let (client, _, owner, _, sac_admin, fx, root) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &1_000_000);
    client.deposit(&owner, &1_000_000);
    client.seal_beneficiaries(&root);

    env.ledger().with_mut(|l| l.timestamp += 60);
    let bob = Address::generate(&env);
    let alice_heir = &fx.heirs[0];
    let bob_heir = &fx.heirs[1];
    let n1 = decode_32(&env, &alice_heir.nullifier_hex);
    // Bob signs with Bob's real ML-DSA-65 key but tries to reuse Alice's Groth16 proof & 60% share
    let (bob_pk, bob_sig) =
        heir_sign_claim(&env, &client, bob_heir, &bob, &n1, alice_heir.share_bps);
    let alice_proof = heir_proof(&env, alice_heir);

    assert_eq!(
        client.try_claim_estate(
            &bob,
            &alice_heir.share_bps,
            &n1,
            &bob_pk,
            &bob_sig,
            &alice_proof
        ),
        Err(Ok(VaultError::InvalidZkProof))
    );
}

#[test]
fn test_owner_withdraw_while_alive_resets_heartbeat() {
    let env = Env::default();
    let (client, _, owner, token_client, sac_admin, _, _) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &500_000);
    client.deposit(&owner, &500_000);

    env.ledger().with_mut(|l| l.timestamp += 50);
    let dest = Address::generate(&env);
    let rem = client.withdraw(&dest, &200_000);
    assert_eq!(rem, 300_000);
    assert_eq!(token_client.balance(&dest), 200_000);
    assert_eq!(client.seconds_until_unlock(), 60);
}

#[test]
fn test_blend_yield_compounding_and_auto_unwind_on_heir_claim() {
    use aeon_yield_adapter::{AeonYieldPool, AeonYieldPoolClient};

    let env = Env::default();
    let (client, vault_id, owner, token_client, sac_admin, fx, root) =
        setup_vault(&env, 31_536_000, None); // 1-year inactivity window

    // Deploy Blend v2.1-compatible AeonYieldPool at 5.00% APY (500 bps)
    let pool_admin = Address::generate(&env);
    let pool_id = env.register(
        AeonYieldPool,
        (pool_admin.clone(), token_client.address.clone(), 500u32),
    );
    let pool = AeonYieldPoolClient::new(&env, &pool_id);

    // Sponsor backs the interest reserve with 1,000,000 stroops
    sac_admin.mint(&pool_admin, &1_000_000);
    pool.fund_yield_reserve(&pool_admin, &1_000_000);

    // Owner deposits 10,000,000 stroops, seals beneficiaries, supplies 8,000,000 to yield
    sac_admin.mint(&owner, &10_000_000);
    client.deposit(&owner, &10_000_000);
    client.seal_beneficiaries(&root);
    client.set_yield_adapter(&Some(pool_id.clone()));
    let supplied = client.supply_to_yield(&8_000_000);
    assert_eq!(supplied, 8_000_000);
    assert_eq!(token_client.balance(&vault_id), 2_000_000);

    // Fast-forward exactly 1 full year -> 5% APY on 8,000,000 = 400,000 accrued yield!
    env.ledger().with_mut(|l| l.timestamp += 31_536_000);
    assert_eq!(client.total_estate_value(), 10_400_000);
    assert!(client.is_unlocked_by_time());

    // Heir #1 (Alice, 60%) claims -> vault AUTO-UNWINDS 8,400,000 from yield pool atomically!
    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, h1.share_bps);
    let p1 = heir_proof(&env, h1);

    let payout1 = client.claim_estate(&alice, &h1.share_bps, &n1, &pk1, &sig1, &p1);
    // 60% of 10,400,000 (principal + accrued yield) = 6,240,000!
    assert_eq!(payout1, 6_240_000);
    assert_eq!(token_client.balance(&alice), 6_240_000);
    assert_eq!(pool.position_balance(&vault_id), 0);
    assert_eq!(token_client.balance(&vault_id), 4_160_000);
}

#[test]
fn test_adversarial_unsealed_zero_root_and_invalid_share_bounds() {
    let env = Env::default();
    let (client, _, owner, _, sac_admin, fx, root) = setup_vault(&env, 60, None);
    sac_admin.mint(&owner, &1_000_000);

    // Zero/negative amounts rejected
    assert_eq!(client.try_deposit(&owner, &0), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(client.try_deposit(&owner, &-5), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(client.try_withdraw(&owner, &0), Err(Ok(VaultError::InvalidAmount)));

    client.deposit(&owner, &1_000_000);

    // Zero Merkle root rejected
    assert_eq!(
        client.try_seal_beneficiaries(&BytesN::from_array(&env, &[0u8; 32])),
        Err(Ok(VaultError::InvalidMerkleRoot))
    );

    // Claim before sealing beneficiaries rejected
    env.ledger().with_mut(|l| l.timestamp += 60);
    let alice = Address::generate(&env);
    let h1 = &fx.heirs[0];
    let n1 = decode_32(&env, &h1.nullifier_hex);
    let (pk1, sig1) = heir_sign_claim(&env, &client, h1, &alice, &n1, h1.share_bps);
    let p1 = heir_proof(&env, h1);
    assert_eq!(
        client.try_claim_estate(&alice, &h1.share_bps, &n1, &pk1, &sig1, &p1),
        Err(Ok(VaultError::BeneficiariesNotSealed))
    );

    // Seal root, then check invalid share_bps (0 and 10_001)
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| l.timestamp += 60);
    assert_eq!(
        client.try_claim_estate(&alice, &0, &n1, &pk1, &sig1, &p1),
        Err(Ok(VaultError::InvalidShareBps))
    );
    assert_eq!(
        client.try_claim_estate(&alice, &10_001, &n1, &pk1, &sig1, &p1),
        Err(Ok(VaultError::InvalidShareBps))
    );
}

#[test]
fn test_adversarial_yield_adapter_cannot_detach_with_active_position() {
    use aeon_yield_adapter::{AeonYieldPool, AeonYieldPoolClient};

    let env = Env::default();
    let (client, _, owner, token_client, sac_admin, _, _) = setup_vault(&env, 3_600, None);

    let pool_admin = Address::generate(&env);
    let pool_id = env.register(
        AeonYieldPool,
        (pool_admin.clone(), token_client.address.clone(), 500u32),
    );
    let pool = AeonYieldPoolClient::new(&env, &pool_id);
    sac_admin.mint(&pool_admin, &100_000);
    pool.fund_yield_reserve(&pool_admin, &100_000);

    sac_admin.mint(&owner, &1_000_000);
    client.deposit(&owner, &1_000_000);
    client.set_yield_adapter(&Some(pool_id.clone()));
    client.supply_to_yield(&500_000);

    // Detaching yield adapter while 500,000 stroops are still in pool MUST fail
    assert_eq!(
        client.try_set_yield_adapter(&None),
        Err(Ok(VaultError::YieldPositionActive))
    );

    // After recalling full position back to vault, detaching and withdrawing succeed
    client.recall_from_yield(&500_000);
    client.set_yield_adapter(&None);
    let dest = Address::generate(&env);
    let rem = client.withdraw(&dest, &1_000_000);
    assert_eq!(rem, 0);
    assert_eq!(token_client.balance(&dest), 1_000_000);
}

#[test]
#[should_panic]
fn test_adversarial_unauthorized_heartbeat_rejected() {
    let env = Env::default();
    // Deliberately do NOT call env.mock_all_auths()
    let owner = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let (_, vk, _) = load_fixture(&env);
    let vault_id = env.register(
        AeonVault,
        (owner, sac.address(), 60u64, vk, None::<BytesN<65>>, None::<Address>),
    );
    let client = AeonVaultClient::new(&env, &vault_id);
    client.heartbeat();
}

#[test]
#[should_panic]
fn test_adversarial_constructor_rejects_off_curve_vk_g1() {
    let env = Env::default();
    let owner = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin);
    let (_, mut vk, _) = load_fixture(&env);
    // (1, 3) is off-curve on BN254 (3^2 != 1^3 + 3)
    let mut bad_g1 = [0u8; 64];
    bad_g1[31] = 1;
    bad_g1[63] = 3;
    vk.alpha_g1 = Bn254G1Affine::from_bytes(BytesN::from_array(&env, &bad_g1));
    // __constructor must reject malformed VK at deploy time!
    env.register(
        AeonVault,
        (owner, sac.address(), 60u64, vk, None::<BytesN<65>>, None::<Address>),
    );
}

#[test]
fn tiny_balance_preserves_claim_until_topped_up() {
    let env = Env::default();
    let (client, id, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
    admin.mint(&owner, &10_000);
    client.deposit(&owner, &1);
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| l.timestamp += 60);
    let recipient = Address::generate(&env);
    let h = &fx.heirs[0];
    let n = decode_32(&env, &h.nullifier_hex);
    let (pk, sig) = heir_sign_claim(&env, &client, h, &recipient, &n, h.share_bps);
    let proof = heir_proof(&env, h);
    for top_up in [0, 9998] {
        if top_up > 0 { client.deposit(&owner, &top_up); }
        assert_eq!(client.try_claim_estate(&recipient, &h.share_bps, &n, &pk, &sig, &proof), Err(Ok(VaultError::PayoutTooSmall)));
        assert_eq!(client.get_config().claimed_bps, 0);
        assert!(!client.get_config().estate_unlocked);
        assert!(!client.is_nullifier_spent(&n));
        assert_eq!(token.balance(&id), 1 + top_up);
    }
    client.deposit(&owner, &1);
    assert_eq!(client.claim_estate(&recipient, &h.share_bps, &n, &pk, &sig, &proof), 6000);
    assert_eq!(token.balance(&recipient), 6000);
}

#[test]
fn reverse_order_sweeps_fractional_units_only_on_final_payment() {
    let env = Env::default();
    let (client, id, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
    admin.mint(&owner, &10_003);
    client.deposit(&owner, &10_003);
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| l.timestamp += 60);
    for (index, expected) in [(2, 1500), (1, 2500), (0, 6003)] {
        let recipient = Address::generate(&env);
        let h = &fx.heirs[index];
        let n = decode_32(&env, &h.nullifier_hex);
        let (pk, sig) = heir_sign_claim(&env, &client, h, &recipient, &n, h.share_bps);
        let proof = heir_proof(&env, h);
        assert_eq!(client.claim_estate(&recipient, &h.share_bps, &n, &pk, &sig, &proof), expected);
        assert_eq!(token.balance(&recipient), expected);
    }
    assert_eq!(client.get_config().claimed_bps, 10_000);
    assert_eq!(token.balance(&id), 0);
}

#[test]
fn renew_instance_without_resetting_inheritance_timer() {
    use soroban_sdk::testutils::storage::Instance;
    let env = Env::default();
    let (client, id, _, _, _, _, root) = setup_vault(&env, 60, None);
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| {
        l.sequence_number += 200;
        l.timestamp += 1000;
    });
    let ttl = || env.as_contract(&id, || env.storage().instance().get_ttl());
    let before = ttl();
    client.renew_ttl();
    assert!(ttl() > before);
    assert_eq!(client.seconds_until_unlock(), 0);
}

#[allow(dead_code)]
pub(super) fn guardian_fixture(env: &Env) -> (AeonVaultClient<'_>, Address, BytesN<32>) {
    let (vault, _, owner, _, _, _, root) = setup_vault(env, 60, None);
    (vault, owner, root)
}

#[test]
fn financial_check_all_orders_conserve_the_opening_balance() {
    let orders = [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
    ];
    // Independent 60/25/15 allocation examples, in stroops. Only the last heir gets the remainder.
    let examples: [(i128, [i128; 3], i128); 6] = [
        (10_000, [6_000, 2_500, 1_500], 0),
        (10_001, [6_000, 2_500, 1_500], 1),
        (10_003, [6_001, 2_500, 1_500], 2),
        (10_019, [6_011, 2_504, 1_502], 2),
        (100_000_007, [60_000_004, 25_000_001, 15_000_001], 1),
        (1_000_000_000, [600_000_000, 250_000_000, 150_000_000], 0),
    ];
    for (amount, shares, remainder) in examples {
        for order in orders {
            let env = Env::default();
            let (client, vault, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
            admin.mint(&owner, &amount);
            client.deposit(&owner, &amount);
            client.seal_beneficiaries(&root);
            env.ledger().with_mut(|l| l.timestamp += 60);
            let mut credited = 0;
            let mut bps = 0;
            for (position, index) in order.into_iter().enumerate() {
                let heir = &fx.heirs[index];
                let recipient = Address::generate(&env);
                let n = decode_32(&env, &heir.nullifier_hex);
                let (pk, sig) =
                    heir_sign_claim(&env, &client, heir, &recipient, &n, heir.share_bps);
                let proof = heir_proof(&env, heir);
                let paid = client.claim_estate(&recipient, &heir.share_bps, &n, &pk, &sig, &proof);
                let expected = shares[index] + if position == 2 { remainder } else { 0 };
                assert_eq!(
                    paid, expected,
                    "estate {amount}, order {order:?}, heir {index}"
                );
                let credit = token.balance(&recipient);
                assert_eq!(credit, expected);
                credited += credit;
                bps += heir.share_bps;
                assert_eq!(token.balance(&vault) + credited, amount);
                assert_eq!(client.get_config().claimed_bps, bps);
                assert_eq!(client.get_config().unlocked_snapshot_balance, amount);
                assert!(client.is_nullifier_spent(&n));
            }
            assert_eq!(credited, amount);
            assert_eq!(token.balance(&vault), 0);
            assert_eq!(bps, 10_000);
        }
    }
}

#[test]
fn financial_check_top_up_and_interval_change_at_deadline() {
    let env = Env::default();
    let (client, vault, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
    admin.mint(&owner, &10_001);
    client.deposit(&owner, &9_999);
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| l.timestamp += 59);
    assert_eq!(client.seconds_until_unlock(), 1);
    client.set_inactivity_secs(&20);
    assert_eq!(client.seconds_until_unlock(), 20);
    env.ledger().with_mut(|l| l.timestamp += 19);
    client.deposit(&owner, &1);
    assert_eq!(client.seconds_until_unlock(), 1);
    let heir = &fx.heirs[1];
    let recipient = Address::generate(&env);
    let n = decode_32(&env, &heir.nullifier_hex);
    let (pk, sig) = heir_sign_claim(&env, &client, heir, &recipient, &n, heir.share_bps);
    let proof = heir_proof(&env, heir);
    assert_eq!(
        client.try_claim_estate(&recipient, &heir.share_bps, &n, &pk, &sig, &proof),
        Err(Ok(VaultError::VaultStillActive))
    );
    assert_eq!(token.balance(&recipient), 0);
    assert!(!client.is_nullifier_spent(&n));
    env.ledger().with_mut(|l| l.timestamp += 1);
    assert_eq!(
        client.claim_estate(&recipient, &heir.share_bps, &n, &pk, &sig, &proof),
        2_500
    );
    assert_eq!(
        client.try_deposit(&owner, &1),
        Err(Ok(VaultError::EstateAlreadyUnlocked))
    );
    assert_eq!(token.balance(&owner), 1);
    assert_eq!(token.balance(&vault), 7_500);
    assert_eq!(token.balance(&recipient), 2_500);
}

#[test]
fn financial_check_grace_and_hold_compose_at_claim_time() {
    use soroban_sdk::{IntoVal, Symbol};
    let env = Env::default();
    let (client, vault, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
    admin.mint(&owner, &12_000);
    client.deposit(&owner, &12_000);
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| l.timestamp += 59);
    if client.version() == 2 {
        let guardian = Address::generate(&env);
        env.invoke_contract::<()>(
            &vault,
            &Symbol::new(&env, "set_guardian"),
            (Some(guardian),).into_val(&env),
        );
        env.invoke_contract::<()>(
            &vault,
            &Symbol::new(&env, "set_guardian_delay"),
            (10u64,).into_val(&env),
        );
        assert_eq!(client.seconds_until_unlock(), 11);
        env.invoke_contract::<()>(
            &vault,
            &Symbol::new(&env, "emergency_hold"),
            (15u64,).into_val(&env),
        );
        assert_eq!(client.seconds_until_unlock(), 26);
        env.ledger().with_mut(|l| l.timestamp += 25);
    }
    assert_eq!(client.seconds_until_unlock(), 1);
    let heir = &fx.heirs[2];
    let recipient = Address::generate(&env);
    let n = decode_32(&env, &heir.nullifier_hex);
    let (pk, sig) = heir_sign_claim(&env, &client, heir, &recipient, &n, heir.share_bps);
    let proof = heir_proof(&env, heir);
    assert_eq!(
        client.try_claim_estate(&recipient, &heir.share_bps, &n, &pk, &sig, &proof),
        Err(Ok(VaultError::VaultStillActive))
    );
    assert_eq!(token.balance(&vault), 12_000);
    env.ledger().with_mut(|l| l.timestamp += 1);
    assert_eq!(
        client.claim_estate(&recipient, &heir.share_bps, &n, &pk, &sig, &proof),
        1_800
    );
    assert_eq!(token.balance(&recipient), 1_800);
    assert_eq!(token.balance(&vault), 10_200);
}

#[test]
fn financial_check_direct_token_transfer_after_snapshot() {
    let env = Env::default();
    let (client, vault, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
    admin.mint(&owner, &20_000);
    client.deposit(&owner, &10_000);
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| l.timestamp += 60);

    for (index, amount) in [(0, 6_000), (1, 2_500), (2, 1_500)] {
        if index == 1 {
            // A token transfer is distinct from the vault's now-closed deposit method.
            token.transfer(&owner, &vault, &10_000);
            assert_eq!(
                client.try_recover_surplus(),
                Err(Ok(VaultError::SettlementIncomplete))
            );
            assert_eq!(client.get_config().remaining_snapshot, Some(4_000));
        }
        let heir = &fx.heirs[index];
        let recipient = Address::generate(&env);
        let n = decode_32(&env, &heir.nullifier_hex);
        let (pk, sig) = heir_sign_claim(&env, &client, heir, &recipient, &n, heir.share_bps);
        let proof = heir_proof(&env, heir);
        assert_eq!(
            client.claim_estate(&recipient, &heir.share_bps, &n, &pk, &sig, &proof),
            amount
        );
        assert_eq!(token.balance(&recipient), amount);
        assert_eq!(client.get_config().unlocked_snapshot_balance, 10_000);
    }
    assert_eq!(client.get_config().remaining_snapshot, Some(0));
    assert_eq!(token.balance(&vault), 10_000);
    env.mock_auths(&[]);
    assert!(client.try_recover_surplus().is_err());
    assert_eq!(token.balance(&vault), 10_000);
    env.mock_all_auths();
    assert_eq!(client.recover_surplus(), 10_000);
    assert_eq!(env.auths()[0].0, owner);
    assert_eq!(token.balance(&owner), 10_000);
    assert_eq!(client.recover_surplus(), 0);
    token.transfer(&owner, &vault, &7);
    assert_eq!(client.recover_surplus(), 7);
    assert_eq!(token.balance(&vault), 0);
}

#[test]
fn financial_check_random_splits_conserve_snapshot_including_dust() {
    let env = Env::default();
    let (client, ..) = setup_vault(&env, 60, None);
    let original = client.get_config();
    let mut state = 0x5ae0_3616_1234_5678u64;
    let mut next = || {
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
        state >> 16
    };
    for _ in 0..10_000 {
        let mut cfg = original.clone();
        let amount = 10_000 + i128::from(next());
        let count = 1 + (next() % 16) as u32;
        cfg.unlocked_snapshot_balance = amount;
        let mut available = amount;
        let mut surplus = 0;
        for left in (0..count).rev() {
            if cfg.claimed_bps > 0 {
                surplus += i128::from(next());
            }
            let unclaimed = MAX_BPS - cfg.claimed_bps;
            let share = if left == 0 {
                unclaimed
            } else {
                1 + next() as u32 % (unclaimed - left)
            };
            let expected = if left == 0 {
                available
            } else {
                amount * i128::from(share) / 10_000
            };
            let paid = cfg
                .settle_share(share, cfg.claimed_bps + share, available + surplus)
                .unwrap();
            assert_eq!(paid, expected);
            assert!(paid > 0);
            available -= paid;
            assert_eq!(cfg.remaining_snapshot, Some(available));
        }
        assert_eq!(cfg.claimed_bps, 10_000);
        assert_eq!(available, 0);
    }
}

#[test]
fn financial_check_large_short_and_legacy_balances() {
    let env = Env::default();
    let (client, ..) = setup_vault(&env, 60, None);
    let mut cfg = client.get_config();
    cfg.unlocked_snapshot_balance = i128::MAX;
    assert_eq!(cfg.settle_share(5_000, 5_000, i128::MAX), Ok(i128::MAX / 2));
    let left = i128::MAX / 2 + 1;
    assert_eq!(
        cfg.settle_share(5_000, 10_000, left - 1),
        Err(VaultError::InsufficientVaultBalance)
    );
    assert_eq!(cfg.remaining_snapshot, Some(left));
    assert_eq!(cfg.settle_share(5_000, 10_000, left), Ok(left));

    cfg.claimed_bps = 8_500;
    cfg.unlocked_snapshot_balance = 10_003;
    cfg.remaining_snapshot = None;
    assert_eq!(cfg.settle_share(1_500, 10_000, 11_502), Ok(1_500));
}

#[test]
fn financial_check_competing_claims_and_storage_renewal() {
    use soroban_sdk::testutils::storage::{Instance, Persistent};
    let env = Env::default();
    let (client, vault, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
    admin.mint(&owner, &10_003);
    client.deposit(&owner, &10_003);
    client.seal_beneficiaries(&root);
    env.ledger().with_mut(|l| l.timestamp += 60);
    let heir = &fx.heirs[0];
    let n = decode_32(&env, &heir.nullifier_hex);
    let proof = heir_proof(&env, heir);
    let first = Address::generate(&env);
    let other = Address::generate(&env);
    let bps = heir.share_bps;
    let (pk, a) = heir_sign_claim(&env, &client, heir, &first, &n, bps);
    let (_, b) = heir_sign_claim(&env, &client, heir, &other, &n, bps);
    let (_, self_payment) = heir_sign_claim(&env, &client, heir, &vault, &n, bps);
    assert_eq!(
        client.try_claim_estate(&vault, &bps, &n, &pk, &self_payment, &proof),
        Err(Ok(VaultError::InvalidAmount))
    );
    assert!(!client.is_nullifier_spent(&n));
    assert_eq!(
        client.claim_estate(&first, &bps, &n, &pk, &a, &proof),
        6_001
    );
    let replay = || {
        assert_eq!(
            client.try_claim_estate(&other, &bps, &n, &pk, &b, &proof),
            Err(Ok(VaultError::NullifierAlreadySpent))
        );
        assert_eq!(client.get_config().remaining_snapshot, Some(4_002));
    };
    replay();
    assert_eq!(token.balance(&other), 0);
    assert_eq!(token.balance(&first), 6_001);
    let (ttl, spent) = env.as_contract(&vault, || {
        (
            env.storage().instance().get_ttl(),
            env.storage()
                .persistent()
                .get_ttl(&DataKey::Nullifier(n.clone())),
        )
    });
    let advance = ttl.min(spent) - 1;
    env.ledger().with_mut(|l| {
        l.sequence_number += advance;
        l.timestamp += u64::from(advance) * 5;
    });
    client.renew_ttl();
    assert!(env.as_contract(&vault, || env.storage().instance().get_ttl()) > 1);
    replay();
    assert_eq!(advance + 1, spent);
    env.ledger().with_mut(|l| {
        l.sequence_number += 2;
        l.timestamp += 10;
    });
    assert!(client.is_nullifier_spent(&n));
    let restored = env.as_contract(&vault, || {
        env.storage()
            .persistent()
            .get_ttl(&DataKey::Nullifier(n.clone()))
    });
    assert!(restored > 0);
    replay();
}

#[test]
fn financial_check_upgrade_without_remaining_snapshot() {
    use soroban_sdk::{Map, Val};
    for upgrade_at in [0, 1] {
        let env = Env::default();
        let (client, vault, owner, token, admin, fx, root) = setup_vault(&env, 60, None);
        admin.mint(&owner, &20_003);
        client.deposit(&owner, &10_003);
        client.seal_beneficiaries(&root);
        env.ledger().with_mut(|l| l.timestamp += 60);
        for (index, heir) in fx.heirs.iter().enumerate() {
            if index == upgrade_at {
                let mut legacy = client.get_config();
                legacy.remaining_snapshot = None;
                env.as_contract(&vault, || {
                    let store = env.storage().instance();
                    let mut fields: Map<Symbol, Val> = store.get(&DataKey::Config).unwrap();
                    fields
                        .remove(Symbol::new(&env, "remaining_snapshot"))
                        .unwrap();
                    store.set(&DataKey::Config, &fields);
                });
                assert_eq!(client.get_config(), legacy);
            }
            if index == 1 {
                token.transfer(&owner, &vault, &10_000);
            }
            let recipient = Address::generate(&env);
            let n = decode_32(&env, &heir.nullifier_hex);
            let (pk, sig) = heir_sign_claim(&env, &client, heir, &recipient, &n, heir.share_bps);
            let proof = heir_proof(&env, heir);
            let expected = [6_001, 2_500, if upgrade_at == 0 { 1_502 } else { 1_500 }][index];
            assert_eq!(
                client.claim_estate(&recipient, &heir.share_bps, &n, &pk, &sig, &proof),
                expected
            );
            assert_eq!(token.balance(&recipient), expected);
        }
        assert_eq!(
            client.recover_surplus(),
            if upgrade_at == 0 { 10_000 } else { 10_002 }
        );
    }
}
