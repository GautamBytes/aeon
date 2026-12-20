# AEON | Rehearse a digital inheritance on Stellar

[Open AEON](https://gautambytes.github.io/aeon/) · [Try the browser demo](https://gautambytes.github.io/aeon/try.html) · [Open the recovery kit](https://gautambytes.github.io/aeon/recover.html) · [Film and receipts](https://gautambytes.github.io/aeon/evidence/) · [Pitch deck](https://gautambytes.github.io/aeon/AEON-pitch.pdf) · [Testnet evidence](docs/RESULTS.md)

What would someone need to collect their share if you stopped checking in? AEON lets an owner deposit test XLM and issue a private card to each heir. A second browser can read one card, check the sealed plan and receive that share after inactivity. The owner never gives the heir their account secret.

**Testnet prototype only.** Use fictional labels. A copied plain card can be used by someone else. Protected exports require a separate unlock code. Inactivity does not establish death. This does not create a legal will. When running the optional Next.js version, the local server holds a temporary wallet in memory. Signing access expires after two hours or on server shutdown. To sign externally choose Connect Varial with a funded Stellar Testnet account. Run a single local instance. Never expose the signer to the internet.

[Competitive field](docs/stellar-field.md) · [Market landscape](docs/market-landscape.md) · [Commercial plan](docs/commercial-plan.md) · [Pilot calculator](docs/pilot.html) · [Engineering review](docs/engineering-review.md)

**Distribution rule.** Fund through the app before payouts begin. The first payout freezes the allocation balance. The final heir receives the unpaid part of that snapshot, including rounding. Only the owner can recover later direct transfers after all shares settle. Earlier deployed vaults retain the old final-balance rule. See [the financial checks](docs/financial-checks.md). Previous recordings use the former Freighter name. The current client uses Varial.

[Field notebook](apps/web/public/field-kit.html) · [Two-pair study plan](docs/PILOT.md) · [Problem evidence](docs/problem-evidence.md). Use the notebook only for coded notes. The /study timer is practice only.

## Use the live app

[Create a vault](https://gautambytes.github.io/aeon/vault/) and choose a short interval. Deposit free Testnet XLM, set the split, and save your cards, encrypted backup and separate unlock details before leaving the page. Open [Claim a share](https://gautambytes.github.io/aeon/claim/) in another profile. The [guardian](https://gautambytes.github.io/aeon/guardian/) can request a temporary hold. [The lab](https://gautambytes.github.io/aeon/lab/) generates disposable samples and checks a proof on Testnet.

The public app builds proofs and signs in the browser. Disposable keys are held in memory in one tab. Refreshing, closing or leaving the app discards them. A public vault ID supports read-only inspection. For ongoing wallet control connect a funded Varial Testnet account before creating the vault. A passkey on a temporary wallet checks device approval locally for check-ins. It cannot restore the wallet or enforce an independent on-chain policy.

See [deployment and verification](docs/HOSTED.md). The film, receipts and interactive replay live separately from the home page.

## Protect a card or backup

Use [the protected handoff guide](docs/PROTECTION.md) for encrypted QR and JSON exports, separate unlock codes, optional key files, owner backup rehearsal and credential replacement. Check the owner dashboard or run `pnpm storage:status` to inspect storage lifetimes. The film follows the original plain-card example and a separate encrypted recovery trial.

## Try the standalone handoff

After the frozen install, run `pnpm portable` and open `apps/web/public/portable/try.html` directly. This file contains the app, fonts, proof code and circuit. Choose a simulated 90-second tour or create three disposable wallets in the browser and transact on Stellar Testnet. The guided example uses 10 test XLM and a 10-second interval. Actual time depends on the network. Keep the tab open. A plain card is a private bearer credential. For a protected handoff, select Protect these cards before starting the live trial.

No Next.js service is needed for this version. The browser connects to Stellar for free test funding, transaction preparation, submission and confirmation. The two roles share one browser for this demonstration. The separate-profile flow below exercises the full owner controls.

### What if the app is gone?

Save the [standalone recovery file](https://gautambytes.github.io/aeon/recover.html) before going offline, or copy `apps/web/public/portable/recover.html` after building. Save one unclaimed JSON card separately. Close the app, stop the server, then open the recovery file directly. No AEON service is involved. See [the recovery guide](docs/RECOVERY.md) for trust boundaries and the CLI.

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

The original 60/40 rehearsal and the updated protected handoff used separate registries. See [both renewal receipts](docs/RESULTS.md) and [the protected recovery trial](docs/PROTECTION.md). The current CLI deployment recorded **five WASM builds** and **15 lifecycle receipts** on **Stellar Protocol 30 Testnet** (`https://soroban-testnet.stellar.org`). Full machine-readable receipts are stored in [`deployments/testnet-latest.json`](./deployments/testnet-latest.json).

| Contract | Testnet Contract ID | Compiled WASM SHA-256 |
| --- | --- | --- |
| **AeonRegistry** (`CAP-85`) | [`CD6P7BWCK44D4OQUEKYOFWZKW7AA45K7PTMNAUFJBPQQGPDKKFHV6SOX`](https://stellar.expert/explorer/testnet/contract/CD6P7BWCK44D4OQUEKYOFWZKW7AA45K7PTMNAUFJBPQQGPDKKFHV6SOX) | `f8101bd5932aa40ae4cc0c6a2bfb7f778b12567df9a205f79042f54e101b2daf` |
| **AeonVault** (`ExternalRef`, live V1 → V2) | [`CAAZWSHF46SWY7FEVAJDLLSWFO376EG5KBG3OAQHN3LG6RU5JMKLQOW2`](https://stellar.expert/explorer/testnet/contract/CAAZWSHF46SWY7FEVAJDLLSWFO376EG5KBG3OAQHN3LG6RU5JMKLQOW2) | V1: `2f22dbc7f3c69d18c538d9f280ed4ad2e579137944fc9e2ab60ead6823f497b4`<br>V2: `ee20931eb2f661267a98b7b6a8517a1a4f684927373394893f3b3322f658f9b3` |
| **AeonYieldPool** (Blend v2.1 ABI) | [`CDB3HURMI2TNZV3PJSVU362RJFVUMEYIWXTB5VJIWJPAWBSWEXP53JP3`](https://stellar.expert/explorer/testnet/contract/CDB3HURMI2TNZV3PJSVU362RJFVUMEYIWXTB5VJIWJPAWBSWEXP53JP3) | `75211fe3d983188aa943608b236d734cc1f19ded2720818b2d1b10e8a90878ee` |
| **Groth16Verifier** (Standalone BN254) | [`CA3DAMCZQCITYQPGAGXYWPYSD2JNET63VC4QT2DGUUAV6O473VTTG46T`](https://stellar.expert/explorer/testnet/contract/CA3DAMCZQCITYQPGAGXYWPYSD2JNET63VC4QT2DGUUAV6O473VTTG46T) | `d7671be45185d9c9ae5d71ac285150e53806b9265682768cfcbda18de80fe421` |
| **Native XLM SAC** | [`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) | Built-in Testnet SAC |

### Key Verified Testnet Transactions

| Milestone | Transaction | Result |
|---|---|---|
| Deploy verifier | [30cec120…011a7705](https://horizon-testnet.stellar.org/transactions/30cec120aa9d783867d8b1bfb0ee9d2aca54324418f7096ddd577d58011a7705) | Standalone proof checks |
| Deploy vault | [e9abd359…2371f875](https://horizon-testnet.stellar.org/transactions/e9abd359c6f6651fe5c30018462eccafae5e9e5f0e5a6e23476380402371f875) | V1 external reference |
| Supply 5 XLM | [2904cf53…f9fab0fa](https://horizon-testnet.stellar.org/transactions/2904cf53a607bbeae0352192811184f2bea2d5fd9b40785bc6fa3afbf9fab0fa) | Test yield adapter |
| Seal beneficiary plan | [5563a52e…3a1c90a6](https://horizon-testnet.stellar.org/transactions/5563a52e0b26860d3edc4de2be7407bd8357825ca3db085121584c473a1c90a6) | Commitment `2e063131cf5e…` |
| P-256 heartbeat | [419c3d74…1e3d4612](https://horizon-testnet.stellar.org/transactions/419c3d74554b755e16a20a06546d24907a6630d3035b5bf3e997b8661e3d4612) | CLI software key |
| Governed upgrade | [5478b66b…ac5c0cf7](https://horizon-testnet.stellar.org/transactions/5478b66bbe695cd174bc3b428f72927aad8c3e9857160fd6d0fa5de2ac5c0cf7) | V1 to V2 |
| First claim | [caabefa6…aad60e5b](https://horizon-testnet.stellar.org/transactions/caabefa64925c1bebc31d680cceb062a06094158785863f16badb9c4aad60e5b) | 60,000,001 stroops paid, fee 0.0141421 test XLM, ledger 6350687 |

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
2. `pnpm contracts:test` — **68 Rust unit & adversarial tests** (Groth16, CAP-85/86/87, Blend yield unwind, VK curve checks, timelock-bypass & yield-detach guards)
3. `pnpm sdk:test` — TypeScript strict typecheck + **16 SDK tests** (`ML-DSA-65`, `BN254` Groth16, `secp256r1`, compact QR expansion, canonical XDR claim message)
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

## Testnet scope and limitations

| Component | Status Today | Notes / Mainnet Path |
| --- | --- | --- |
| Soroban Contracts (`AeonVault` V1/V2, `AeonRegistry`, `Groth16Verifier`) | **Live on Stellar Protocol 30 Testnet** | Full `CAP-85`, `CAP-86`, `CAP-87`, `secp256r1`, and `BN254` execution verified on-chain. Requires formal external audit before Mainnet. |
| Yield Integration (`AeonYieldPool`) | **Blend v2.1-compatible ABI pool on Testnet** | Implements exact Blend v2.1 `submit(from, spender, to, Vec<Request>)` ABI (`0 = Supply`, `1 = Withdraw`) with a prefunded test reserve and automatic unwind on `claim_estate`. Point `set_yield_adapter` to an audited Blend v2.1 Mainnet pool in production. |
| Groth16 Trusted Setup (`aeon_heir_final.zkey`) | **Local deterministic dev Powers-of-Tau** | Sufficient for Testnet verification and reproducibility. Production deployment requires a multi-party ceremony (Perpetual Powers of Tau + circuit-specific Phase 2). |
| Outer Stellar Transaction Envelope | **Classic Ed25519 fee-payer envelope** | Soroban verifies the heir's `ML-DSA-65` (`CAP-87`) signature inside `claim_estate`, binding `(vault, recipient, nullifier, share_bps)`. The outer transaction fee-payer uses standard Stellar Ed25519 accounts until native protocol-level PQ accounts exist; any relayer can submit the outer tx without being able to redirect funds. |
| `CAP-88` Sub-Second `closeTimeMs` | **Off-chain ledger header XDR telemetry** | Soroban `env.ledger().timestamp()` exposes whole seconds (`closeTimeMs / 1000`). On-chain inactivity timers operate in whole seconds; `closeTimeMs` is read off-chain from ledger headers for audit receipts. |

---

## License

AEON’s original code uses the [MIT license](LICENSE). The compiled witness calculator includes GPL-3.0 templates. See [third-party notices and corresponding source](THIRD-PARTY.md).

[Scope 23 device and restart tests](docs/DEVICE-TESTS.md) include the verified Testnet recovery, physical checks still pending, and reproducible local scripts.

## Standalone verification records

[Two live handoffs and the shutdown test](docs/PORTABLE-TRIALS.md) · [Late transfers and concurrency](docs/financial-checks.md)
