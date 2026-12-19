#![no_std]
#[cfg(feature = "contract")]
use soroban_sdk::{contract, contractimpl};
use soroban_sdk::{
    contracterror, contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine, Bn254G2Affine},
    vec, Env, Vec,
};

/// BN254 Groth16 Verification Key in uncompressed big-endian Soroban/Ethereum format:
/// - G1 points: 64 bytes (`be_bytes(X) || be_bytes(Y)`)
/// - G2 points: 128 bytes (`be_bytes(X_c1) || be_bytes(X_c0) || be_bytes(Y_c1) || be_bytes(Y_c0)`)
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VerificationKey {
    pub alpha_g1: Bn254G1Affine,
    pub beta_g2: Bn254G2Affine,
    pub gamma_g2: Bn254G2Affine,
    pub delta_g2: Bn254G2Affine,
    /// `ic` length must be `public_inputs.len() + 1` (for AEON's 5 public signals, `ic.len() == 6`).
    pub ic: Vec<Bn254G1Affine>,
}

/// BN254 Groth16 Proof (`pi_a`, `pi_b`, `pi_c`).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Groth16Proof {
    pub a: Bn254G1Affine,
    pub b: Bn254G2Affine,
    pub c: Bn254G1Affine,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VerifierError {
    /// `vk.ic.len()` does not equal `public_inputs.len() + 1`.
    InvalidPublicInputLength = 1,
    /// One or more G1 points are not on the BN254 curve.
    InvalidCurvePoint = 2,
}

/// Core library verifier usable directly inside `AeonVault` or via the standalone contract.
///
/// Checks the standard Groth16 pairing equation via Protocol 25 native BN254 host functions:
///   `e(-A, B) * e(alpha, beta) * e(vk_x, gamma) * e(C, delta) == 1`
/// where `vk_x = ic[0] + sum_{i=0..k-1} public_inputs[i] * ic[i + 1]`.
pub fn verify_groth16(
    env: &Env,
    vk: &VerificationKey,
    proof: &Groth16Proof,
    public_inputs: &Vec<Bn254Fr>,
) -> Result<bool, VerifierError> {
    if vk.ic.len() != public_inputs.len() + 1 {
        return Err(VerifierError::InvalidPublicInputLength);
    }

    let bn254 = env.crypto().bn254();

    // Validate proof G1 points are on-curve (G2 subgroup checks are enforced by the Soroban host in pairing_check)
    if !bn254.g1_is_on_curve(&proof.a) || !bn254.g1_is_on_curve(&proof.c) {
        return Err(VerifierError::InvalidCurvePoint);
    }

    // Compute vk_x = ic[0] + MSM(ic[1..], public_inputs)
    let ic0 = vk.ic.get(0).ok_or(VerifierError::InvalidPublicInputLength)?;
    let mut vk_x = ic0;

    if !public_inputs.is_empty() {
        let mut bases: Vec<Bn254G1Affine> = Vec::new(env);
        for i in 0..public_inputs.len() {
            let pt = vk
                .ic
                .get(i + 1)
                .ok_or(VerifierError::InvalidPublicInputLength)?;
            bases.push_back(pt);
        }
        let msm = bn254.g1_msm(bases, public_inputs.clone());
        vk_x = bn254.g1_add(&vk_x, &msm);
    }

    let neg_a = -proof.a.clone();
    let vp1 = vec![
        env,
        neg_a,
        vk.alpha_g1.clone(),
        vk_x,
        proof.c.clone(),
    ];
    let vp2 = vec![
        env,
        proof.b.clone(),
        vk.beta_g2.clone(),
        vk.gamma_g2.clone(),
        vk.delta_g2.clone(),
    ];

    Ok(bn254.pairing_check(vp1, vp2))
}

#[cfg(feature = "contract")]
#[contract]
pub struct Groth16Verifier;

#[cfg(feature = "contract")]
#[contractimpl]
impl Groth16Verifier {
    pub fn verify(
        env: Env,
        vk: VerificationKey,
        proof: Groth16Proof,
        public_inputs: Vec<Bn254Fr>,
    ) -> Result<bool, VerifierError> {
        verify_groth16(&env, &vk, &proof, &public_inputs)
    }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use serde::Deserialize;
    use soroban_sdk::BytesN;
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
    struct TestVector {
        vk: JsonVk,
        proof: JsonProof,
        public_inputs: StdVec<StdString>,
    }

    fn decode_g1(env: &Env, hex_str: &str) -> Bn254G1Affine {
        let raw = hex::decode(hex_str).expect("valid g1 hex");
        let arr: [u8; 64] = raw.try_into().expect("64-byte G1");
        Bn254G1Affine::from_bytes(BytesN::from_array(env, &arr))
    }

    fn decode_g2(env: &Env, hex_str: &str) -> Bn254G2Affine {
        let raw = hex::decode(hex_str).expect("valid g2 hex");
        let arr: [u8; 128] = raw.try_into().expect("128-byte G2");
        Bn254G2Affine::from_bytes(BytesN::from_array(env, &arr))
    }

    fn decode_fr(env: &Env, hex_str: &str) -> Bn254Fr {
        let raw = hex::decode(hex_str).expect("valid fr hex");
        let arr: [u8; 32] = raw.try_into().expect("32-byte Fr");
        Bn254Fr::from_bytes(BytesN::from_array(env, &arr))
    }

    fn load_fixture(env: &Env) -> (VerificationKey, Groth16Proof, Vec<Bn254Fr>) {
        const RAW: &str =
            include_str!("../../../circuits/artifacts/soroban_test_vector.json");
        let tv: TestVector = serde_json::from_str(RAW).expect("valid test vector json");

        let mut ic = Vec::new(env);
        for item in &tv.vk.ic {
            ic.push_back(decode_g1(env, item));
        }

        let vk = VerificationKey {
            alpha_g1: decode_g1(env, &tv.vk.alpha_g1),
            beta_g2: decode_g2(env, &tv.vk.beta_g2),
            gamma_g2: decode_g2(env, &tv.vk.gamma_g2),
            delta_g2: decode_g2(env, &tv.vk.delta_g2),
            ic,
        };

        let proof = Groth16Proof {
            a: decode_g1(env, &tv.proof.a),
            b: decode_g2(env, &tv.proof.b),
            c: decode_g1(env, &tv.proof.c),
        };

        let mut pub_inputs = Vec::new(env);
        for item in &tv.public_inputs {
            pub_inputs.push_back(decode_fr(env, item));
        }

        (vk, proof, pub_inputs)
    }

    #[test]
    fn test_real_snarkjs_groth16_proof_verifies_on_soroban() {
        let env = Env::default();
        let contract_id = env.register(Groth16Verifier, ());
        let client = Groth16VerifierClient::new(&env, &contract_id);

        let (vk, proof, pub_inputs) = load_fixture(&env);
        assert_eq!(pub_inputs.len(), 5);
        assert_eq!(vk.ic.len(), 6);

        env.cost_estimate().budget().reset_default();
        let ok = client.verify(&vk, &proof, &pub_inputs);
        let cpu = env.cost_estimate().budget().cpu_instruction_cost();
        let mem = env.cost_estimate().budget().memory_bytes_cost();
        std::println!("Real BN254 Groth16 verify (5 public inputs) -> CPU: {cpu}, Mem: {mem} bytes");
        assert!(ok, "Real snarkjs Groth16 proof MUST verify on Soroban BN254!");
    }

    #[test]
    fn test_tampered_share_bps_fails_verification() {
        let env = Env::default();
        let contract_id = env.register(Groth16Verifier, ());
        let client = Groth16VerifierClient::new(&env, &contract_id);

        let (vk, proof, mut pub_inputs) = load_fixture(&env);
        // Attempt to forge shareBps from 6000 -> 9999
        let forged = Bn254Fr::from_u256(soroban_sdk::U256::from_u32(&env, 9999));
        pub_inputs.set(4, forged);

        assert!(!client.verify(&vk, &proof, &pub_inputs));
    }

    #[test]
    fn test_tampered_merkle_root_fails_verification() {
        let env = Env::default();
        let contract_id = env.register(Groth16Verifier, ());
        let client = Groth16VerifierClient::new(&env, &contract_id);

        let (vk, proof, mut pub_inputs) = load_fixture(&env);
        let mut fake = [0u8; 32];
        fake[31] = 7;
        pub_inputs.set(0, Bn254Fr::from_bytes(BytesN::from_array(&env, &fake)));

        assert!(!client.verify(&vk, &proof, &pub_inputs));
    }

    #[test]
    fn test_tampered_nullifier_fails_verification() {
        let env = Env::default();
        let contract_id = env.register(Groth16Verifier, ());
        let client = Groth16VerifierClient::new(&env, &contract_id);

        let (vk, proof, mut pub_inputs) = load_fixture(&env);
        let mut fake = [0u8; 32];
        fake[31] = 9;
        pub_inputs.set(1, Bn254Fr::from_bytes(BytesN::from_array(&env, &fake)));

        assert!(!client.verify(&vk, &proof, &pub_inputs));
    }

    #[test]
    fn test_tampered_pk_hash_fails_verification() {
        let env = Env::default();
        let contract_id = env.register(Groth16Verifier, ());
        let client = Groth16VerifierClient::new(&env, &contract_id);

        let (vk, proof, mut pub_inputs) = load_fixture(&env);
        let mut fake = [0u8; 32];
        fake[31] = 42;
        pub_inputs.set(2, Bn254Fr::from_bytes(BytesN::from_array(&env, &fake)));

        assert!(!client.verify(&vk, &proof, &pub_inputs));
    }

    #[test]
    fn test_wrong_public_input_length_returns_error() {
        let env = Env::default();
        let contract_id = env.register(Groth16Verifier, ());
        let client = Groth16VerifierClient::new(&env, &contract_id);

        let (vk, proof, mut pub_inputs) = load_fixture(&env);
        pub_inputs.pop_back();
        let res = client.try_verify(&vk, &proof, &pub_inputs);
        assert_eq!(res, Err(Ok(VerifierError::InvalidPublicInputLength)));
    }

    #[test]
    fn test_off_curve_g1_point_returns_error() {
        let env = Env::default();
        let contract_id = env.register(Groth16Verifier, ());
        let client = Groth16VerifierClient::new(&env, &contract_id);

        let (vk, mut proof, pub_inputs) = load_fixture(&env);
        // (1, 3) is NOT on y^2 = x^3 + 3 over BN254 Fq (since 9 != 4)
        let mut bad_g1 = [0u8; 64];
        bad_g1[31] = 1;
        bad_g1[63] = 3;
        proof.a = Bn254G1Affine::from_bytes(BytesN::from_array(&env, &bad_g1));

        let res = client.try_verify(&vk, &proof, &pub_inputs);
        assert_eq!(res, Err(Ok(VerifierError::InvalidCurvePoint)));
    }
}
