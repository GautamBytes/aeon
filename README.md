# AEON | Rehearse a digital inheritance on Stellar

[Watch the 2:56 film and inspect the transactions](https://gautambytes.github.io/aeon/) · [Pitch deck](https://gautambytes.github.io/aeon/AEON-pitch.pdf) · [Testnet evidence](docs/RESULTS.md)

What would someone need to collect their share if you stopped checking in? AEON lets an owner deposit test XLM and issue a private card to each heir. A second browser can read one card, check the sealed plan and receive that share after inactivity. The owner never gives the heir their account secret.

**Testnet prototype only.** Use fictional labels. A copied card can be used by someone else. Inactivity does not establish death. This does not create a legal will. By default the local server holds a temporary wallet in memory. Signing access expires after two hours or on server shutdown. To sign externally choose Connect Varial with a funded Stellar Testnet account. Run a single local instance. Never expose the signer to the internet.

[Competitive field](docs/stellar-field.md) · [Market landscape](docs/market-landscape.md) · [Commercial plan](docs/commercial-plan.md) · [Pilot calculator](docs/pilot.html) · [Engineering review](docs/engineering-review.md)

**Distribution rule.** Fund through the app before payouts begin. The last valid share receives the full remaining balance, including any late incoming token transfers. See [the financial checks](docs/financial-checks.md). Previous recordings use the former Freighter name. The current client uses Varial.

[Field notebook](apps/web/public/field-kit.html) · [Two-pair study plan](docs/PILOT.md) · [Problem evidence](docs/problem-evidence.md). Use the notebook only for coded notes. The /study timer is practice only.

## How to run the demo

Use Node 24 and pnpm 12.29.0. No environment variables or personal wallet are required for the guided demo. The web walkthrough uses the existing Testnet registry and the included circuit artifacts. It needs network access to Friendbot and Stellar RPC.

```sh
pnpm install --frozen-lockfile
pnpm web:build
pnpm --filter @aeon/web start
```

1. Open [AEON](http://localhost:3000) and choose **Create a vault**. Select one minute, open a disposable Testnet account and deposit 10 test XLM. After creation, reload and use Resume vault to read the live state during the same session. Save your private backup before reloading. No credentials are persisted by the app.
2. Review the 60/40 split. Prepare the cards, then seal the plan. Save both private files or print the cards. Give each person only their own card. This service cannot reproduce lost cards.
3. Choose **Enable passkey** and **Check in with passkey** on a supported device. Otherwise choose **Check in now**. The on-chain owner heartbeat restarts the clock. After expiry a returning owner may still renew until the first payout.
4. In a separate profile on the same machine, open **I have a card** and load the first JSON or a clear image of its QR. Check the card, wait for the ledger window and claim. Open the linked transaction and inspect its effects. Expect 6 test XLM. Use a third profile for the other card. Refresh the owner view to see the total.
5. Visit the [evidence lab](http://localhost:3000/lab) for the separate CLI deployment and throwaway proof samples. Never use a real card there. The standalone verifier simulates a proof check and cannot transfer funds.

**Trust boundaries.** The guided page generates the card key and signs locally. Its prover receives the public key, share, salt and Merkle path. The local wallet service verifies WebAuthn and signs the owner heartbeat. The separate CLI uses a software P-256 key with the contract's direct signature method. Sealing publishes a commitment. Claims disclose the recipient address and share. An outer Stellar account still signs transactions.

[Rehearsal evidence](docs/RESULTS.md) · [Product assumptions and human trials](docs/VALIDATION.md) · [Project overview](docs/SUBMISSION.md) · [Implementation plan](docs/PLAN.md) · [Security](SECURITY.md)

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
| **AeonRegistry** (`CAP-85`) | [`CBE2HU3NRR2VDDB64OUTE7TFSF3TZYX4KDNSLNV3D7Y7F3F377CVCVUP`](https://stellar.expert/explorer/testnet/contract/CBE2HU3NRR2VDDB64OUTE7TFSF3TZYX4KDNSLNV3D7Y7F3F377CVCVUP) | `f8101bd5932aa40ae4cc0c6a2bfb7f778b12567df9a205f79042f54e101b2daf` |
| **AeonVault** (`ExternalRef`, live V1 → V2) | [`CCHSWFAMDAV4DEBYGLFMMJXLTEGOUHXM4LJFGUC53L6ANO5FNJ7LHUNI`](https://stellar.expert/explorer/testnet/contract/CCHSWFAMDAV4DEBYGLFMMJXLTEGOUHXM4LJFGUC53L6ANO5FNJ7LHUNI) | V1: `6e453b30...455ca212`<br>V2: `57c833a2...327ae6e1` |
| **AeonYieldPool** (Blend v2.1 ABI) | [`CATLSXYAZQCHVJ3G3C3H3HWBPSKWMLS62K6DZ6DBY6NNY7YNMCFS3IPD`](https://stellar.expert/explorer/testnet/contract/CATLSXYAZQCHVJ3G3C3H3HWBPSKWMLS62K6DZ6DBY6NNY7YNMCFS3IPD) | `75211fe3d983188aa943608b236d734cc1f19ded2720818b2d1b10e8a90878ee` |
| **Groth16Verifier** (Standalone BN254) | [`CBMIC2MWZBMIMS4XHKX4SPT3AKRC7SRRJCD5B623DQPMBV2RU5ISVQQG`](https://stellar.expert/explorer/testnet/contract/CBMIC2MWZBMIMS4XHKX4SPT3AKRC7SRRJCD5B623DQPMBV2RU5ISVQQG) | `d7671be45185d9c9ae5d71ac285150e53806b9265682768cfcbda18de80fe421` |
| **Native XLM SAC** | [`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) | Built-in Testnet SAC |

### Key Verified Testnet Transactions

| Milestone | Transaction | Result |
|---|---|---|
| Deploy verifier | [8f2fa598…78c802bb](https://horizon-testnet.stellar.org/transactions/8f2fa5984bb4f675708b0ef6e1a4e56010e721203b76a5cddd62a7ae78c802bb) | Standalone proof checks |
| Deploy vault | [52ff1788…a8c997ee](https://horizon-testnet.stellar.org/transactions/52ff1788b96f4ceb3e6c604316756333f8cf700a998067b73d4c8127a8c997ee) | V1 external reference |
| Supply 5 XLM | [045d7996…78a6508f](https://horizon-testnet.stellar.org/transactions/045d7996b1a843263abec3993192ce8ac5d39068a5056dbfbbbfd54e78a6508f) | Test yield adapter |
| Seal beneficiary plan | [9dad9004…cdde6688](https://horizon-testnet.stellar.org/transactions/9dad90046d4690e4789aca5ea293307819634d0564ed7c864e513e41cdde6688) | Commitment `2f16e7e0f3c2…` |
| P-256 heartbeat | [3a955b9a…b9c5ca99](https://horizon-testnet.stellar.org/transactions/3a955b9ade1cc9a343f3fcfad05d93292c02252519c5dd8618786b95b9c5ca99) | CLI software key |
| Governed upgrade | [8614735c…88acd22d](https://horizon-testnet.stellar.org/transactions/8614735c504b06d408e9cb84edfdc50a057eb396f86c5b4e2ebf373188acd22d) | V1 to V2 |
| First claim | [88aee9fe…c69c8c5d](https://horizon-testnet.stellar.org/transactions/88aee9fef6ad2f421263ca42d62cccb1ff35fac0ae4104a796561ccfc69c8c5d) | 60,000,001 stroops paid, fee 0.0138290 test XLM, ledger 6348192 |

Live Testnet negative simulations also confirmed fail-closed rejection:
- Double-claim replay rejected: `HostError: Error(Contract, #9)` (`NullifierAlreadySpent`)
- 1-bit tampered ML-DSA-65 signature rejected: `HostError: Error(Crypto, InvalidInput)`

---

## Additional journeys

- [Owner and external wallet](docs/WALLET.md). A first payout needs a vault funded with at least 0.001 XLM. Replacement issues a full new set of cards. Revoke a lost card by resealing before the first payout.
- [Independent recovery](docs/RECOVERY.md). A single JSON credential and public recipient address are enough to rehearse a claim outside the web app.
- Appoint a guardian by public address under Timing and emergency guardian. Use another browser profile for the guardian. The hold extends the scheduled deadline once, for at most seven days. The owner can revoke it.
- Check the remaining storage lifetime and use Renew storage and Renew registry while entries are live. Expired or archived data is outside this tool's recovery guarantee.
- [Measurement](docs/VALIDATION.md) and [local evidence](docs/RESULTS.md). The system has been exercised with automated profiles. Unassisted human trials are still open.

## Build and verify the contracts

### Prerequisites

- **Node.js** `24.x` and **pnpm** `12.x` (`corepack enable`)
- **Rust** toolchain with `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- **Stellar CLI** [30.1.0 binaries](https://github.com/stellar/stellar-cli/releases/tag/v30.1.0). Compiling the CLI from source on Ubuntu also requires `libdbus-1-dev` and `pkg-config`.

### 1. Install Dependencies & Run Complete End-to-End Verification (1 Command)

```bash
pnpm install --frozen-lockfile
pnpm verify
```

`pnpm verify` runs the following checks. The final check needs the deployed Testnet state. Use `pnpm verify:local` to omit that RPC check.
1. `pnpm contracts:build` — Compiles the test fixture and all 5 optimized `wasm32v1-none` Soroban contracts
2. `pnpm contracts:test` — **60 Rust unit & adversarial tests** (Groth16, CAP-85/86/87, Blend yield unwind, VK curve checks, timelock-bypass & yield-detach guards)
3. `pnpm sdk:test` — TypeScript strict typecheck + **7 SDK tests** (`ML-DSA-65`, `BN254` Groth16, `secp256r1`, compact QR expansion, canonical XDR claim message)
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

AEON’s original code uses the [MIT license](LICENSE). The compiled witness calculator includes GPL-3.0 templates. See [third-party notices and corresponding source](THIRD-PARTY.md).

[Scope 23 device and restart tests](docs/DEVICE-TESTS.md) include the verified Testnet recovery, physical checks still pending, and reproducible local scripts.
