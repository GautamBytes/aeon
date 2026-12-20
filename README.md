# AEON | Rehearse a digital inheritance on Stellar

What would someone need to collect their share if you stopped checking in? AEON lets an owner deposit test XLM and issue a private card to each heir. A second browser can read one card, check the sealed plan and receive that share after inactivity. The owner never gives the heir their account secret.

**Testnet prototype only.** Use fictional labels. A copied card can be used by someone else. Inactivity does not establish death. This does not create a legal will. The server holds disposable wallet keys in memory for two hours at most. Run a single local instance. Never expose the signer to the internet.

## Try it with two browser profiles

Use Node 24 and pnpm 12.29.0. The web walkthrough uses the existing Testnet registry and the included circuit artifacts. It needs network access to Friendbot and Stellar RPC.

```sh
pnpm install --frozen-lockfile
pnpm web:build
pnpm --filter @aeon/web start
```

1. Open [AEON](http://localhost:3000) and choose **Create a vault**. Select one minute, open a disposable Testnet account and deposit 10 test XLM. Keep this tab open. Reloading clears the plan and owner controls.
2. Review the 60/40 split. Prepare the cards, then seal the plan. Save both private files or print the cards. Give each person only their own card. This service cannot reproduce lost cards.
3. Choose **Enable passkey** and **Check in with passkey** on a supported device. Otherwise choose **Check in now**. The on-chain owner heartbeat restarts the clock. After expiry a returning owner may still renew until the first payout.
4. In a separate profile on the same machine, open **I have a card** and load the first JSON or a clear image of its QR. Check the card, wait for the ledger window and claim. Open the linked transaction and inspect its effects. Expect 6 test XLM. Use a third profile for the other card. Refresh the owner view to see the total.
5. Visit the [evidence lab](http://localhost:3000/lab) for the separate CLI deployment and throwaway proof samples. Never use a real card there. The standalone verifier simulates a proof check and cannot transfer funds.

**Trust boundaries.** The guided page generates the card key and signs locally. Its prover receives the public key, share, salt and Merkle path. The local wallet service verifies WebAuthn and signs the owner heartbeat. The separate CLI uses a software P-256 key with the contract's direct signature method. Sealing publishes a commitment. Claims disclose the recipient address and share. An outer Stellar account still signs transactions.

[Rehearsal evidence](docs/RESULTS.md) · [Product assumptions and human trials](docs/VALIDATION.md) · [Submission draft](docs/SUBMISSION.md) · [Implementation plan](docs/PLAN.md) · [Security](SECURITY.md)

## Architecture

```text
                    +-------------------------------------------+
                    |      AeonRegistry (CAP-85 Governance)     |
                    |  Admin (propose) + Guardian (veto/rollback)|
                    |  Timelocked ExternalRef: "aeon-vault-..." |
                    +---------------------+---------------------+
                                          | ExternalRef (atomic 1-tx V1 -> V2)
                                          v
+--------------------+     +-----------------------------------------------+
| Owner Passkey      |---->|   AeonVault (V1 -> V2 via CAP-86 Sparse Read) |
| secp256r1 (P-256)  |     |  - beneficiary_root (32B Poseidon Merkle root)|
| monotonic nonce    |     |  - unlocked_snapshot_balance + dust sweep     |
+--------------------+     |  - pin_to_wasm() sovereignty opt-out          |
                           +--------+-----------------------------+--------+
                                    |                             |
             Supply / Auto-Unwind   |                             | On-chain claim_estate()
                                    v                             v
                   +--------------------------------+   +----------------------------+
                   | AeonYieldPool (Blend v2.1 ABI) |   | 1. BN254 Groth16 Verify    |
                   | submit(Supply / Withdraw)      |   |    (Protocol 25 pairing)   |
                   +--------------------------------+   | 2. ML-DSA-65 Verify        |
                                                        |    (Protocol 30 CAP-87)    |
                                                        | 3. Persistent Nullifier    |
                                                        +----------------------------+
```

---

## Live Stellar Protocol 30 Testnet Deployment

The baseline CLI deployment recorded **five WASM builds** and **15 lifecycle receipts** on **Stellar Protocol 30 Testnet** (`https://soroban-testnet.stellar.org`). Full machine-readable receipts are stored in [`deployments/testnet-latest.json`](./deployments/testnet-latest.json).

| Contract | Testnet Contract ID | Compiled WASM SHA-256 |
| --- | --- | --- |
| **AeonRegistry** (`CAP-85`) | [`CAXU54DTQFHXFGKIUQ2BRXASRGPGKGNCJOVGBZPY7CYC4MTYBDKMVV4A`](https://stellar.expert/explorer/testnet/contract/CAXU54DTQFHXFGKIUQ2BRXASRGPGKGNCJOVGBZPY7CYC4MTYBDKMVV4A) | `4ca1f188c91bd698aa2cc840d10d5e9589e9defcfaf77b36b5d94763660dab35` |
| **AeonVault** (`ExternalRef`, live V1 → V2) | [`CDIXXNWLH7P6DOPQWUFR2HVKDCXXF2YBYWM62VQZCXJZ6GB5Z5RGVPHN`](https://stellar.expert/explorer/testnet/contract/CDIXXNWLH7P6DOPQWUFR2HVKDCXXF2YBYWM62VQZCXJZ6GB5Z5RGVPHN) | V1: `71c61a6b...4af8488f`<br>V2: `57c833a2...327ae6e1` |
| **AeonYieldPool** (Blend v2.1 ABI) | [`CDCTY3OVYSZGY4N6CQZPFGPYYRTO25JF6FD2T5BLUJ26TQ7P4QX5U6TH`](https://stellar.expert/explorer/testnet/contract/CDCTY3OVYSZGY4N6CQZPFGPYYRTO25JF6FD2T5BLUJ26TQ7P4QX5U6TH) | `75211fe3d983188aa943608b236d734cc1f19ded2720818b2d1b10e8a90878ee` |
| **Groth16Verifier** (Standalone BN254) | [`CB5WDLNVVHVQCA37363WECDXX7YMMZGH5XGPETVFYQS4D23BU3NKH3CS`](https://stellar.expert/explorer/testnet/contract/CB5WDLNVVHVQCA37363WECDXX7YMMZGH5XGPETVFYQS4D23BU3NKH3CS) | `d7671be45185d9c9ae5d71ac285150e53806b9265682768cfcbda18de80fe421` |
| **Native XLM SAC** | [`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) | Built-in Testnet SAC |

### Key Verified Testnet Transactions

| Milestone | Transaction Hash | Result |
| --- | --- | --- |
| Deploy Standalone `Groth16Verifier` | [`c4b89f1d...4ca2ba58`](https://stellar.expert/explorer/testnet/tx/c4b89f1de39800d8492c6e15f9b9e4a9430fe93c9f77d65b04b9ee0b4ca2ba58) | Live BN254 Groth16 verifier for RPC & on-chain proofs |
| Deploy `ExternalRef` Vault (V1) | [`b7c5a079...ecfb3615`](https://stellar.expert/explorer/testnet/tx/b7c5a079642bcfa0b5236930d07136f0c6b1393e38bbf338cc32e93ecfb3615f) | Vault bound to `AeonRegistry` track (`version = 1`), VK curve-checked |
| Supply 5 XLM to Yield Pool | [`12cc2d0f...a0deda5b`](https://stellar.expert/explorer/testnet/tx/12cc2d0fca1d696b46a92269dd1c0d259402f8b13bbd4f2226447c72a0deda5b) | Vault supplies tokens via `authorize_as_current_contract` |
| Seal Hidden Beneficiary Root | [`6a5875e0...039a40b`](https://stellar.expert/explorer/testnet/tx/6a5875e03cb4f951929d1abc885bf866c5643f454dd34600e32cce35a039a40b) | 32-byte Poseidon root sealed (`0x2a859395...`) |
| `secp256r1` Passkey Heartbeat | [`1a1d95e7...f2e13ea`](https://stellar.expert/explorer/testnet/tx/1a1d95e7f1785d3bf02fe66d9e889d267a4ec3c286fe0aa401b1ddefff2e13ea) | P-256 signature verified; monotonic nonce incremented |
| Atomic `CAP-85` V1 → V2 Upgrade | [`322f0220...45fbf356`](https://stellar.expert/explorer/testnet/tx/322f02201a4aef33697ac91907a0b5b5ea0f1d874917dbb6b972a90e45fbf356) | Vault flipped to `v2`; `CAP-86` read `guardian_delay_secs = null` |
| Live BN254 Groth16 + `ML-DSA-65` Claim | [`aa813cbe...31dd178f`](https://stellar.expert/explorer/testnet/tx/aa813cbebfc1631fca60593168c9488885acca1184abc78c71498dc31dd178fa) | **60,000,002 stroops** paid (60% of 10 XLM + yield unwind); yield pos = `0`; fee **0.0128450 XLM** (Ledger `6330764`) |

Live Testnet negative simulations also confirmed fail-closed rejection:
- Double-claim replay rejected: `HostError: Error(Contract, #9)` (`NullifierAlreadySpent`)
- 1-bit tampered ML-DSA-65 signature rejected: `HostError: Error(Crypto, InvalidInput)`

---

## Measured Protocol 30 Benchmarks

Measured directly on Soroban Protocol 30 (`soroban-sdk 30.1.0`) host budget meters and live Testnet execution:

| Operation | Soroban CPU Instructions | Memory | Notes |
| --- | ---: | ---: | --- |
| `CAP-87` `ml_dsa_44_verify` | 1,586,460 | 34,499 B | 1,312 B pubkey / 2,420 B sig |
| `CAP-87` `ml_dsa_65_verify` | 2,550,878 | 53,955 B | NIST Level 3 (1,952 B pubkey / 3,309 B sig) |
| Protocol 25 `BN254` Groth16 verify (5 inputs) | 27,326,998 | 287,331 B | 1,591 R1CS constraints (`aeon_heir.circom`) |
| **Full `AeonVault::claim_estate`** | **30,489,705** | **521,792 B** | **30.5% of 100M CPU cap**; 0.0128 XLM Testnet fee |

---

## How to Run

### Prerequisites

- **Node.js** `24.x` and **pnpm** `12.x` (`corepack enable`)
- **Rust** toolchain with `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- **Stellar CLI** `>= 30.1.0` (`brew install stellar-cli` or `cargo install stellar-cli`)

### 1. Install Dependencies & Run Complete End-to-End Verification (1 Command)

```bash
pnpm install --frozen-lockfile
pnpm verify
```

`pnpm verify` runs the following checks. The final check needs the deployed Testnet state. Use `pnpm verify:local` to omit that RPC check.
1. `pnpm contracts:build` — Compiles the test fixture and all 5 optimized `wasm32v1-none` Soroban contracts
2. `pnpm contracts:test` — **31 Rust unit & adversarial tests** (Groth16, CAP-85/86/87, Blend yield unwind, VK curve checks, timelock-bypass & yield-detach guards)
3. `pnpm sdk:test` — TypeScript strict typecheck + **4 SDK tests** (`ML-DSA-65`, `BN254` Groth16, `secp256r1`, compact QR expansion, canonical XDR claim message)
4. `pnpm web:build` — Next.js 15 typecheck and production build
5. `pnpm verify:testnet` — Live read-only RPC verification against all 5 deployed Stellar Protocol 30 Testnet contracts (including yield pool `position_balance == 0`, registry V2 track hash parity, and live `Groth16Verifier::verify` BN254 pairing check)

### 2. Browser verification

```sh
pnpm exec playwright install chromium
pnpm verify:browser
# Optional: creates real public Testnet transactions from disposable wallets
node scripts/journey.mjs --live
```

Use AEON_CHANNEL=chrome with an existing Chrome installation. The browser runner starts its own localhost server. It never submits a hackathon entry. Default mode reads the baseline deployment and exercises the interface without posting transactions. [Verification guide](.agents/skills/verify-aeon/SKILL.md).

### 3. Re-Run a Fresh Live Testnet Deployment (Optional)

```bash
pnpm demo:testnet
```

This overwrites the local deployment file. Use a separate checkout to preserve the registry used by your cards. The command funds fresh Testnet accounts via Friendbot, uploads all 5 compiled WASMs, deploys `AeonRegistry`, `AeonYieldPool`, standalone `Groth16Verifier`, and a `CAP-85` `ExternalRef` vault, asserts byte-for-byte SDK/contract XDR parity, runs a `secp256r1` passkey heartbeat, executes an atomic V1 → V2 upgrade, claims 60% with a fresh Groth16 + ML-DSA-65 proof, verifies replay & tamper rejection, and updates `deployments/testnet-latest.json`.

---

## Repository Structure

```text
aeon/
├── circuits/
│   ├── aeon_heir.circom              # Depth-4 Poseidon Merkle + shareBps + nullifier circuit (1,591 constraints)
│   └── artifacts/                    # Precompiled WASM, dev zkey, VK, and deterministic Rust/JS test vectors
├── contracts/
│   ├── groth16-verifier/             # Reusable Soroban Protocol 25 BN254 Groth16 verifier library + contract
│   ├── aeon-vault/                   # Core V1 living trust vault (CAP-87, BN254, secp256r1, Blend yield unwind)
│   ├── aeon-vault-v2/                # V2 vault demonstrating CAP-86 zero-migration sparse fields (guardian_delay_secs)
│   ├── aeon-registry/                # Governed CAP-85 ExternalRef fleet registry (timelock + guardian veto/rollback)
│   ├── yield-adapter/                # Blend v2.1-compatible submit() ABI yield pool for Testnet & local tests
│   └── p30-spike/                    # Protocol 30 CAP-85/86/87 & BN254 host benchmark suite
├── packages/sdk/                     # @aeon/sdk: ML-DSA-65, Poseidon Merkle, QR expand, XDR builders, Groth16, RPC
├── apps/web/                         # Next.js 15 AEON Studio, QR Seal Generator, Live Testnet RPC Lab & WebAuthn Lab
├── deployments/testnet-latest.json   # Verified live Stellar Protocol 30 Testnet contract IDs, WASMs & tx hashes
├── SECURITY.md                       # Threat model, audit fixes, and cryptographic assumptions
└── AGENTS.md                         # Concise factual verification guide for automated runners
```

---

## Honest Disclosure: What Is Live Today vs. Simulated / Future Scope

| Component | Status Today | Notes / Mainnet Path |
| --- | --- | --- |
| Soroban Contracts (`AeonVault` V1/V2, `AeonRegistry`, `Groth16Verifier`) | **Live on Stellar Protocol 30 Testnet** | Full `CAP-85`, `CAP-86`, `CAP-87`, `secp256r1`, and `BN254` execution verified on-chain. Requires formal external audit before Mainnet. |
| Yield Integration (`AeonYieldPool`) | **Blend v2.1-compatible ABI pool on Testnet** | Implements exact Blend v2.1 `submit(from, spender, to, Vec<Request>)` ABI (`0 = Supply`, `1 = Withdraw`) with real accrued yield & automatic unwind on `claim_estate`. Point `set_yield_adapter` to an audited Blend v2.1 Mainnet pool in production. |
| Groth16 Trusted Setup (`aeon_heir_final.zkey`) | **Local deterministic dev Powers-of-Tau** | Sufficient for Testnet verification and reproducibility. Production deployment requires a multi-party ceremony (Perpetual Powers of Tau + circuit-specific Phase 2). |
| Outer Stellar Transaction Envelope | **Classic Ed25519 fee-payer envelope** | Soroban verifies the heir's `ML-DSA-65` (`CAP-87`) signature inside `claim_estate`, binding `(vault, recipient, nullifier, share_bps)`. The outer transaction fee-payer uses standard Stellar Ed25519 accounts until native protocol-level PQ accounts exist; any relayer can submit the outer tx without being able to redirect funds. |
| `CAP-88` Sub-Second `closeTimeMs` | **Off-chain ledger header XDR telemetry** | Soroban `env.ledger().timestamp()` exposes whole seconds (`closeTimeMs / 1000`). On-chain inactivity timers operate in whole seconds; `closeTimeMs` is read off-chain from ledger headers for audit receipts. |

---

## License

MIT — see [`LICENSE`](./LICENSE).
