# Security Model & Audit Notes — AEON

## Local rehearsal

Use only disposable accounts, synthetic labels and Testnet XLM. The server holds the account signer for up to two hours, grants access by an HTTP-only session cookie, and loses the key on restart. A party controlling the running machine can control the Testnet wallet. Use separate profiles, one process and one port. Do not run a public service. A passkey authorizes the local check-in service, which submits the owner transaction. It does not protect all session actions.

The guided page keeps the credential seed in browser memory and in the private printed or downloaded card. Custody of a copy is enough to attempt collection. The local proof generator processes witness data. The separate lab uses server-generated sample credentials. Never use real credentials there. The contract hides the split at seal time. Claim arguments include an address and share.

The P-256 method below is demonstrated by the CLI. There is no external audit, real-asset recovery guarantee, or unattended storage maintenance. Testnet resets or archived state can interrupt the demonstration.

## Cryptographic Primitives

| Layer | Primitive | Enforcement Location |
| --- | --- | --- |
| Post-Quantum Heir Authorization | NIST FIPS-204 `ML-DSA-65` (1,952 B pk, 3,309 B sig, context `AEON_P30_HEIR_SEAL`) | On-chain via Soroban Protocol 30 `CAP-87` (`env.crypto().ml_dsa_65_verify`) |
| Beneficiary Privacy & Share Integrity | `BN254` Groth16 over depth-4 Poseidon Merkle tree (`circuits/aeon_heir.circom`, 1,591 constraints) | On-chain via Soroban Protocol 25 `BN254` `pairing_check` |
| Full 256-Bit Public-Key Binding | `SHA-256(ml_dsa_pk)` split into two 128-bit BN254 field elements `(pkHashHi, pkHashLo)` | Derived on-chain from submitted `ml_dsa_pk` and passed as public inputs #3 & #4 |
| Liveness Heartbeat | `secp256r1` (P-256) ECDSA over `SHA-256("AEON_HEARTBEAT_V1:" \|\| vault_xdr \|\| nonce)` | On-chain via Soroban `env.crypto().secp256r1_verify` + monotonic `heartbeat_nonce` |

## Attack Vectors & Mitigations

1. **Front-Running / Recipient Substitution:**
   - The heir's `ML-DSA-65` signature signs the canonical XDR payload `AEON_CLAIM_V1:<vault_xdr>:<recipient_xdr>:<nullifier>:<share_bps_be>`.
   - Both the Soroban contract (`claim_message`) and `@aeon/sdk` (`buildCanonicalClaimMessage`) produce bit-for-bit identical bytes (asserted live during `pnpm demo:testnet`).
   - Substituting `recipient` invalidates the `ML-DSA-65` signature and traps the transaction.
2. **Double-Claim / Nullifier Replay:**
   - The circuit derives a deterministic domain-separated nullifier `Poseidon(pkHashHi, pkHashLo, claimSalt, 11404356)`.
   - On claim, `DataKey::Nullifier(nullifier)` is written to persistent storage (with TTL extension) before token transfer; subsequent claims fail with `VaultError::NullifierAlreadySpent`.
   - *Design note:* Cross-vault nullifier isolation relies on per-vault persistent storage and fresh 248-bit random `claimSalt` generation per vault/re-seal (not hashing `merkleRoot` into the nullifier). Do not reuse the same `(seedHex, claimSalt)` pair across separate vaults if cross-vault unlinkability is required.
3. **Share Forgery & Proportional Decay:**
   - `share_bps` is committed in the Poseidon Merkle leaf and enforced as public input #5.
   - `@aeon/sdk`'s `generateBeneficiaryPlan` requires beneficiary shares to sum to exactly `10,000 bps` by default so estate funds cannot be accidentally stranded.
   - On the first valid claim, the vault unwinds any active yield position and snapshots `unlocked_snapshot_balance`. Every subsequent heir's share is calculated against that snapshot rather than the shrinking balance, and the final claim completing `10,000 bps` sweeps any 1-stroop integer rounding dust.
4. **Living-Owner Precedence Before First Claim:**
   - If `inactivity_secs` (plus V2 `guardian_delay_secs`) elapses but no heir has claimed yet (`estate_unlocked == false`), a returning owner can intentionally call `heartbeat()` or `withdraw()` to reset the timer and cancel unlock. Once the first valid heir claim executes, `estate_unlocked` latches `true` permanently.
5. **Governance Capture / Malicious Fleet Upgrade (`CAP-85`):**
   - `AeonRegistry` separates `admin` (propose) from `guardian` (veto & 1-tx rollback) and enforces a mandatory `timelock_secs` delay.
   - Any vault owner can permanently opt out of shared fleet upgrades at any time by calling `AeonVault::pin_to_wasm(current_wasm_hash)`.
6. **Storage Corruption Across Upgrades (`CAP-86`):**
   - `AeonVaultV2` appends only trailing `Option<T>` fields (`guardian_delay_secs`, `owner_pinned`) to `VaultConfig`, preserving forward and reverse binary compatibility across upgrades and rollbacks.

## Findings Caught & Fixed During Internal Audits

1. **`AeonRegistry::register_track` Timelock Bypass (Fixed):**
   - *Finding:* Calling `register_track` with an already-registered tag previously overwrote the `ExternalRef` pointer immediately without going through `propose_upgrade` and `timelock_secs`.
   - *Fix:* `register_track` checks `env.executable_refs().has(&tag)` and returns `Err(RegistryError::TrackAlreadyExists)`. Once registered, a track can only be updated via timelocked `propose_upgrade` → `execute_upgrade` or guardian `rollback`.
2. **`AeonVault::set_yield_adapter` Active Position Detachment (Fixed):**
   - *Finding:* Changing or removing `yield_adapter` while tokens remained supplied in the yield pool could leave funds outside automatic `claim_estate` unwind.
   - *Fix:* Both `AeonVault` (V1) and `AeonVaultV2` query `position_balance(&self_addr)` on the existing adapter and reject with `Err(VaultError::YieldPositionActive)` until funds are recalled.
3. **`AeonVault::__constructor` Verification Key Curve Validation (Fixed):**
   - *Finding:* Constructor checked `vk.ic.len() == 6` but did not verify that `vk.alpha_g1` and `vk.ic` points lay on the BN254 G1 curve.
   - *Fix:* Both V1 and V2 constructors validate `g1_is_on_curve` on `vk.alpha_g1` and every `vk.ic` point at deployment, failing fast with `VaultError::InvalidVerificationKey`.
4. **Web Claim Lab XDR Binding & Compact QR Round-Trip (Fixed):**
   - *Finding:* `/api/prove` initially signed a UTF-8 preview string instead of Soroban's XDR-encoded `claim_message` and rejected compact QR payloads.
   - *Fix:* Added `buildCanonicalClaimMessage` and `expandCompactQrSeal` in `@aeon/sdk` and wired live Testnet `Groth16Verifier` RPC verification into `/api/prove`.

## Known Limitations & Production Requirements

- **Dev Trusted Setup:** `circuits/artifacts/aeon_heir_final.zkey` was generated with a local deterministic Powers-of-Tau setup for hackathon verification. A multi-party ceremony is required prior to Mainnet use.
- **ExternalRef TTL Liveness:** `AeonRegistry::bump_ref_ttl` is permissionless so keepers, owners, or heirs can keep shared `CAP-85` executable references from archiving over multi-year horizons.
- **Outer Transaction Fee-Payer:** Classic Stellar outer envelopes remain Ed25519; post-quantum security applies to the Soroban-enforced heir authorization and claim binding inside `AeonVault`.
- **Audit Status:** This repository has not undergone an independent third-party security audit. Do not deploy to Mainnet with real user funds without an external audit.

## Current Testnet boundaries

The new deployment refuses the first claim if the total estate is below 10,000 stroops. It also refuses any zero payout. Each non-final claim rounds down against the opening balance. The final claim receives the unpaid snapshot, including rounding. Later direct transfers are recoverable only by the owner after all claims. A mid-distribution upgrade without a reserve pays floor shares and returns untracked residue with the surplus. The legacy deployment has its earlier rules. An SDK update does not retroactively change deployed contracts.

A plain backup contains all beneficiary credentials. Anyone with that file can attempt every claim. [Protected mode](docs/PROTECTION.md) encrypts the owner backup with its own passphrase. Whoever obtains that passphrase and its file can extract every underlying card. Protect both separately. Keep it offline and give each heir only their own card. Browser storage remembers public IDs, receipt hashes and action labels. Replacing shares rotates every credential. Verify the replacement on-chain before distributing new cards. A first successful claim locks the plan. A guardian can only defer an opening for up to seven days per owner cycle. The hold extends the existing deadline and is not a promise of seven days from the request.

The browser service is for local use only. Varial keeps external signing outside the service. The optional passkey applies only to disposable wallet check-ins. It cannot recover a session when the server loses its in-memory key. Storage renewal is manual. No physical wallet, multi-year availability, independent audit or production safety claim is implied.
