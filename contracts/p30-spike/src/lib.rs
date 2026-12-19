#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype,
    crypto::bn254::{Bn254G1Affine, Bn254G2Affine},
    symbol_short, vec, Address, Bytes, BytesN, ContractExecutable, ContractExecutableRef, Env,
    String,
};

/// V1 storage schema used to prove CAP-86 migration-free sparse unpacking.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultStateV1 {
    pub owner: Address,
    pub inactivity_secs: u64,
    pub last_heartbeat: u64,
}

/// V2 storage schema adding Optional fields without migrating existing V1 entries.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultStateV2 {
    pub owner: Address,
    pub inactivity_secs: u64,
    pub last_heartbeat: u64,
    pub guardian_delay_secs: Option<u64>,
    pub owner_pinned: Option<bool>,
}

#[contract]
pub struct P30Spike;

#[contractimpl]
impl P30Spike {
    /// Verifies a NIST FIPS 204 ML-DSA-65 signature natively via CAP-87 host function.
    pub fn verify_mldsa65(
        env: Env,
        pk: BytesN<1952>,
        msg: Bytes,
        sig: BytesN<3309>,
        ctx: Bytes,
    ) -> bool {
        env.crypto().ml_dsa_65_verify(&pk, &msg, &sig, &ctx);
        true
    }

    /// Verifies a NIST FIPS 204 ML-DSA-44 signature natively via CAP-87 host function.
    pub fn verify_mldsa44(
        env: Env,
        pk: BytesN<1312>,
        msg: Bytes,
        sig: BytesN<2420>,
        ctx: Bytes,
    ) -> bool {
        env.crypto().ml_dsa_44_verify(&pk, &msg, &sig, &ctx);
        true
    }

    /// Writes V1 state to instance storage.
    pub fn write_v1(env: Env, state: VaultStateV1) {
        env.storage().instance().set(&symbol_short!("STATE"), &state);
    }

    /// Reads instance storage directly as V2 using CAP-86 sparse unpacking.
    pub fn read_as_v2(env: Env) -> VaultStateV2 {
        env.storage()
            .instance()
            .get(&symbol_short!("STATE"))
            .expect("missing STATE")
    }

    /// Verifies e(g1, g2) * e(-g1, g2) == 1 using Protocol 25 native BN254 pairing_check.
    pub fn check_bn254_identity(env: Env, g1: Bn254G1Affine, g2: Bn254G2Affine) -> bool {
        let neg_g1 = -g1.clone();
        let vp1 = vec![&env, g1, neg_g1];
        let vp2 = vec![&env, g2.clone(), g2];
        env.crypto().bn254().pairing_check(vp1, vp2)
    }

    /// Verifies e(g1, g2) * e(g1, g2) != 1 (negative pairing test).
    pub fn check_bn254_double(env: Env, g1: Bn254G1Affine, g2: Bn254G2Affine) -> bool {
        let vp1 = vec![&env, g1.clone(), g1];
        let vp2 = vec![&env, g2.clone(), g2];
        env.crypto().bn254().pairing_check(vp1, vp2)
    }

    /// Registers/updates a CAP-85 executable reference tag owned by this contract.
    pub fn set_exec_ref(env: Env, tag: String, wasm_hash: BytesN<32>) {
        env.executable_refs().set(&tag, &wasm_hash);
        env.executable_refs().extend_ttl(&tag, 100, 10_000);
    }

    pub fn get_exec_ref(env: Env, tag: String) -> Option<BytesN<32>> {
        env.executable_refs().get(&tag)
    }

    /// Deploys a child contract backed by this contract's CAP-85 ExternalRef tag.
    pub fn deploy_via_ref(env: Env, salt: BytesN<32>, tag: String) -> Address {
        let executable = ContractExecutable::ExternalRef(ContractExecutableRef {
            owner: env.current_contract_address(),
            tag,
        });
        env.deployer()
            .with_current_contract(salt)
            .deploy_contract(executable, ())
    }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use ml_dsa::{MlDsa44, MlDsa65, SigningKey};
    use soroban_sdk::testutils::Address as _;

    // Canonical BN254 G1 generator: (1, 2) in big-endian 64-byte encoding.
    fn bn254_g1_gen(env: &Env) -> Bn254G1Affine {
        let mut bytes = [0u8; 64];
        bytes[31] = 1;
        bytes[63] = 2;
        Bn254G1Affine::from_bytes(BytesN::from_array(env, &bytes))
    }

    // Canonical BN254 G2 generator in Ethereum/Soroban encoding:
    // x_c1 || x_c0 || y_c1 || y_c0 (all 32-byte big-endian).
    fn bn254_g2_gen(env: &Env) -> Bn254G2Affine {
        let bytes: [u8; 128] = [
            // x_c1 = 0x198e9393920d483a7260bfb731fb5d25f1aa493335a9e71297e485b7aef312c2
            0x19, 0x8e, 0x93, 0x93, 0x92, 0x0d, 0x48, 0x3a, 0x72, 0x60, 0xbf, 0xb7, 0x31, 0xfb,
            0x5d, 0x25, 0xf1, 0xaa, 0x49, 0x33, 0x35, 0xa9, 0xe7, 0x12, 0x97, 0xe4, 0x85, 0xb7,
            0xae, 0xf3, 0x12, 0xc2,
            // x_c0 = 0x1800deef121f1e76426a00665e5c4479674322d4f75edadd46debd5cd992f6ed
            0x18, 0x00, 0xde, 0xef, 0x12, 0x1f, 0x1e, 0x76, 0x42, 0x6a, 0x00, 0x66, 0x5e, 0x5c,
            0x44, 0x79, 0x67, 0x43, 0x22, 0xd4, 0xf7, 0x5e, 0xda, 0xdd, 0x46, 0xde, 0xbd, 0x5c,
            0xd9, 0x92, 0xf6, 0xed,
            // y_c1 = 0x090689d0585ff075ec9e99ad690c3395bc4b313370b38ef355acdadcd122975b
            0x09, 0x06, 0x89, 0xd0, 0x58, 0x5f, 0xf0, 0x75, 0xec, 0x9e, 0x99, 0xad, 0x69, 0x0c,
            0x33, 0x95, 0xbc, 0x4b, 0x31, 0x33, 0x70, 0xb3, 0x8e, 0xf3, 0x55, 0xac, 0xda, 0xdc,
            0xd1, 0x22, 0x97, 0x5b,
            // y_c0 = 0x12c85ea5db8c6deb4aab71808dcb408fe3d1e7690c43d37b4ce6cc0166fa7daa
            0x12, 0xc8, 0x5e, 0xa5, 0xdb, 0x8c, 0x6d, 0xeb, 0x4a, 0xab, 0x71, 0x80, 0x8d, 0xcb,
            0x40, 0x8f, 0xe3, 0xd1, 0xe7, 0x69, 0x0c, 0x43, 0xd3, 0x7b, 0x4c, 0xe6, 0xcc, 0x01,
            0x66, 0xfa, 0x7d, 0xaa,
        ];
        Bn254G2Affine::from_bytes(BytesN::from_array(env, &bytes))
    }

    #[test]
    fn test_cap87_ml_dsa_65_valid_passes() {
        let env = Env::default();
        let contract_id = env.register(P30Spike, ());
        let client = P30SpikeClient::new(&env, &contract_id);

        let seed = [0x42u8; 32].into();
        let sk = SigningKey::<MlDsa65>::from_seed(&seed);
        let pk_enc = sk.as_ref().encode();
        let pk_arr: [u8; 1952] = pk_enc.as_slice().try_into().unwrap();

        let msg_bytes = b"AEON_CLAIM_V1:vault=TEST:share=6000";
        let ctx_bytes = b"AEON_P30_HEIR_SEAL";
        let sig = sk
            .expanded_key()
            .sign_deterministic(msg_bytes, ctx_bytes)
            .expect("sign");
        let sig_enc = sig.encode();
        let sig_arr: [u8; 3309] = sig_enc.as_slice().try_into().unwrap();

        env.cost_estimate().budget().reset_default();
        let ok = client.verify_mldsa65(
            &BytesN::from_array(&env, &pk_arr),
            &Bytes::from_slice(&env, msg_bytes),
            &BytesN::from_array(&env, &sig_arr),
            &Bytes::from_slice(&env, ctx_bytes),
        );
        let cpu = env.cost_estimate().budget().cpu_instruction_cost();
        let mem = env.cost_estimate().budget().memory_bytes_cost();
        std::println!("ML-DSA-65 verify -> CPU: {cpu}, Mem: {mem} bytes");
        assert!(ok);
    }

    #[test]
    #[should_panic]
    fn test_cap87_ml_dsa_65_tampered_sig_panics() {
        let env = Env::default();
        let contract_id = env.register(P30Spike, ());
        let client = P30SpikeClient::new(&env, &contract_id);

        let seed = [0x42u8; 32].into();
        let sk = SigningKey::<MlDsa65>::from_seed(&seed);
        let pk_arr: [u8; 1952] = sk.as_ref().encode().as_slice().try_into().unwrap();

        let msg_bytes = b"AEON_CLAIM_V1:vault=TEST:share=6000";
        let ctx_bytes = b"AEON_P30_HEIR_SEAL";
        let sig = sk
            .expanded_key()
            .sign_deterministic(msg_bytes, ctx_bytes)
            .expect("sign");
        let mut sig_arr: [u8; 3309] = sig.encode().as_slice().try_into().unwrap();
        sig_arr[100] ^= 0x01; // flip 1 bit

        client.verify_mldsa65(
            &BytesN::from_array(&env, &pk_arr),
            &Bytes::from_slice(&env, msg_bytes),
            &BytesN::from_array(&env, &sig_arr),
            &Bytes::from_slice(&env, ctx_bytes),
        );
    }

    #[test]
    #[should_panic]
    fn test_cap87_ml_dsa_65_wrong_context_panics() {
        let env = Env::default();
        let contract_id = env.register(P30Spike, ());
        let client = P30SpikeClient::new(&env, &contract_id);

        let seed = [0x42u8; 32].into();
        let sk = SigningKey::<MlDsa65>::from_seed(&seed);
        let pk_arr: [u8; 1952] = sk.as_ref().encode().as_slice().try_into().unwrap();

        let msg_bytes = b"AEON_CLAIM_V1:vault=TEST:share=6000";
        let sig = sk
            .expanded_key()
            .sign_deterministic(msg_bytes, b"AEON_P30_HEIR_SEAL")
            .expect("sign");
        let sig_arr: [u8; 3309] = sig.encode().as_slice().try_into().unwrap();

        client.verify_mldsa65(
            &BytesN::from_array(&env, &pk_arr),
            &Bytes::from_slice(&env, msg_bytes),
            &BytesN::from_array(&env, &sig_arr),
            &Bytes::from_slice(&env, b"WRONG_CTX"),
        );
    }

    #[test]
    fn test_cap87_ml_dsa_44_valid_passes() {
        let env = Env::default();
        let contract_id = env.register(P30Spike, ());
        let client = P30SpikeClient::new(&env, &contract_id);

        let seed = [0x11u8; 32].into();
        let sk = SigningKey::<MlDsa44>::from_seed(&seed);
        let pk_arr: [u8; 1312] = sk.as_ref().encode().as_slice().try_into().unwrap();

        let msg_bytes = b"AEON_CLAIM_V1:vault=TEST:share=2500";
        let ctx_bytes = b"AEON_P30_HEIR_SEAL";
        let sig = sk
            .expanded_key()
            .sign_deterministic(msg_bytes, ctx_bytes)
            .expect("sign");
        let sig_arr: [u8; 2420] = sig.encode().as_slice().try_into().unwrap();

        env.cost_estimate().budget().reset_default();
        let ok = client.verify_mldsa44(
            &BytesN::from_array(&env, &pk_arr),
            &Bytes::from_slice(&env, msg_bytes),
            &BytesN::from_array(&env, &sig_arr),
            &Bytes::from_slice(&env, ctx_bytes),
        );
        let cpu = env.cost_estimate().budget().cpu_instruction_cost();
        let mem = env.cost_estimate().budget().memory_bytes_cost();
        std::println!("ML-DSA-44 verify -> CPU: {cpu}, Mem: {mem} bytes");
        assert!(ok);
    }

    #[test]
    fn test_cap86_sparse_unpacking_zero_migration() {
        let env = Env::default();
        let contract_id = env.register(P30Spike, ());
        let client = P30SpikeClient::new(&env, &contract_id);

        let owner = Address::generate(&env);
        client.write_v1(&VaultStateV1 {
            owner: owner.clone(),
            inactivity_secs: 60,
            last_heartbeat: 1_797_600_000,
        });

        let v2 = client.read_as_v2();
        assert_eq!(v2.owner, owner);
        assert_eq!(v2.inactivity_secs, 60);
        assert_eq!(v2.last_heartbeat, 1_797_600_000);
        assert_eq!(v2.guardian_delay_secs, None);
        assert_eq!(v2.owner_pinned, None);
    }

    #[test]
    fn test_bn254_pairing_check_valid_and_invalid() {
        let env = Env::default();
        let contract_id = env.register(P30Spike, ());
        let client = P30SpikeClient::new(&env, &contract_id);

        let g1 = bn254_g1_gen(&env);
        let g2 = bn254_g2_gen(&env);

        env.cost_estimate().budget().reset_default();
        assert!(client.check_bn254_identity(&g1, &g2));
        let cpu = env.cost_estimate().budget().cpu_instruction_cost();
        std::println!("BN254 2-pair check -> CPU: {cpu}");

        assert!(!client.check_bn254_double(&g1, &g2));
    }

    #[test]
    fn test_cap85_external_ref_deploy_and_invoke() {
        let env = Env::default();
        let registry_id = env.register(P30Spike, ());
        let registry = P30SpikeClient::new(&env, &registry_id);

        const WASM: &[u8] =
            include_bytes!("../../../target/wasm32v1-none/release/aeon_p30_spike.wasm");
        let wasm_hash = env.deployer().upload_contract_wasm(WASM);
        let tag = String::from_str(&env, "aeon-vault-stable");

        registry.set_exec_ref(&tag, &wasm_hash);
        assert_eq!(registry.get_exec_ref(&tag), Some(wasm_hash));

        let salt = BytesN::from_array(&env, &[0xABu8; 32]);
        let child_id = registry.deploy_via_ref(&salt, &tag);
        let child = P30SpikeClient::new(&env, &child_id);

        // Invoke the child contract whose code is resolved dynamically through the CAP-85 ExternalRef!
        let owner = Address::generate(&env);
        child.write_v1(&VaultStateV1 {
            owner: owner.clone(),
            inactivity_secs: 120,
            last_heartbeat: 1_800_000_000,
        });
        let v2 = child.read_as_v2();
        assert_eq!(v2.owner, owner);
        assert_eq!(v2.guardian_delay_secs, None);
    }
}
