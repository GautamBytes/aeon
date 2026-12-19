# Security Model & Audit Notes — AEON

## Cryptographic Primitives

| Layer | Primitive | Enforcement Location |
| --- | --- | --- |
| Post-Quantum Heir Authorization | NIST FIPS-204 `ML-DSA-65` (1,952 B pk, 3,309 B sig, context `AEON_P30_HEIR_SEAL`) | On-chain via Soroban Protocol 30 `CAP-87` (`env.crypto().ml_dsa_65_verify`) |
| Beneficiary Privacy & Share Integrity | `BN254` Groth16 over depth-4 Poseidon Merkle tree (`circuits/aeon_heir.circom`, 1,591 constraints) | On-chain via Soroban Protocol 25 `BN254` `pairing_check` |
| Full 256-Bit Public-Key Binding | `SHA-256(ml_dsa_pk)` split into two 128-bit BN254 field elements `(pkHashHi, pkHashLo)` | Derived on-chain from submitted `ml_dsa_pk` and passed as public inputs #3 & #4 |
| Liveness Heartbeat | `secp256r1` (P-256) ECDSA over `SHA-256("AEON_HEARTBEAT_V1:" \|\| vault_xdr \|\| nonce)` | On-chain via Soroban `env.crypto().secp256r1_verify` + monotonic `heartbeat_nonce` |

## Attack Vectors & Mitigations

1. **Front-Running / Recipient Substitution:**
   - The heir's `ML-DSA-65` signature signs the canonical payload `AEON_CLAIM_V1:<vault_xdr>:<recipient_xdr>:<nullifier>:<share_bps_be>`.
   - Even if an untrusted relayer or mempool observer submits the outer Stellar transaction, substituting `recipient` invalidates the `ML-DSA-65` signature and traps the transaction.
2. **Double-Claim / Nullifier Replay:**
   - The circuit derives a deterministic domain-separated nullifier `Poseidon(DOMAIN_AEON, claimSalt, pkHashHi, pkHashLo)`.
   - On claim, `DataKey::Nullifier(nullifier)` is written to persistent storage (with TTL extension) before token transfer; subsequent claims fail with `VaultError::NullifierAlreadySpent`.
3. **Share Forgery & Proportional Decay:**
   - `share_bps` is both committed in the Poseidon Merkle leaf and enforced as public input #5.
   - On the first valid claim, the vault unwinds any active yield position and snapshots `unlocked_snapshot_balance`. Every subsequent heir's share is calculated against that snapshot rather than the shrinking balance, and the final claim completing `10,000 bps` sweeps any 1-stroop integer rounding dust.
4. **Governance Capture / Malicious Fleet Upgrade (`CAP-85`):**
   - `AeonRegistry` separates `admin` (propose) from `guardian` (veto & 1-tx rollback) and enforces a mandatory `timelock_secs` delay.
   - Any vault owner can permanently opt out of shared fleet upgrades at any time by calling `AeonVault::pin_to_wasm(current_wasm_hash)`.
5. **Storage Corruption Across Upgrades (`CAP-86`):**
   - `AeonVaultV2` appends only trailing `Option<T>` fields (`guardian_delay_secs`, `owner_pinned`) to `VaultConfig`, preserving forward and reverse binary compatibility across upgrades and rollbacks.

## Findings Caught & Fixed During Internal Audit (Scope 9)

1. **`AeonRegistry::register_track` Timelock Bypass (Fixed):**
   - *Finding:* Calling `register_track` with an already-registered tag previously overwrote the `ExternalRef` pointer immediately without going through `propose_upgrade` and `timelock_secs`.
   - *Fix:* `register_track` now checks `env.executable_refs().has(&tag)` and returns `Err(RegistryError::TrackAlreadyExists)`. Once created, a track can only be updated via timelocked `propose_upgrade` → `execute_upgrade` or guardian `rollback`.
2. **`AeonVault::set_yield_adapter` Active Position Detachment (Fixed):**
   - *Finding:* Changing or removing `yield_adapter` while tokens remained supplied in the yield pool could leave funds outside automatic `claim_estate` unwind.
   - *Fix:* Both `AeonVault` (V1) and `AeonVaultV2` now query `position_balance(&self_addr)` on the existing adapter and reject with `Err(VaultError::YieldPositionActive)` until funds are recalled.

## Known Limitations & Production Requirements

- **Dev Trusted Setup:** `circuits/artifacts/aeon_heir_final.zkey` was generated with a local deterministic Powers-of-Tau setup for hackathon verification. A multi-party ceremony is required prior to Mainnet use.
- **ExternalRef TTL Liveness:** `AeonRegistry::bump_ref_ttl` is permissionless so keepers, owners, or heirs can keep shared `CAP-85` executable references from archiving over multi-year horizons.
- **Outer Transaction Fee-Payer:** Classic Stellar outer envelopes remain Ed25519; post-quantum security applies to the Soroban-enforced heir authorization and claim binding inside `AeonVault`.
- **Audit Status:** This repository has not undergone an independent third-party security audit. Do not deploy to Mainnet with real user funds without an external audit.
