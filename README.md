# AEON — Post-Quantum Living Trust & ZK-Sealed Digital Estate Vault

AEON is a non-custodial digital estate and living-trust protocol built natively for **Stellar Protocol 30 ("Bell")**. An asset owner deposits SEP-41 / SAC tokens into an upgradable Soroban vault, deploys idle funds into a Blend v2.1-compatible yield pool, renews liveness via a `secp256r1` (P-256) passkey heartbeat, and seals up to 16 beneficiaries behind a single 32-byte Poseidon Merkle root. Neither heir identities nor share allocations appear on-chain. If the owner stops checking in, each heir presents a printable offline **Quantum Heir Seal**, generates a **BN254 Groth16** membership proof, and signs a recipient-bound **NIST FIPS-204 ML-DSA-65** (`CAP-87`) claim to unwind yield and collect their exact share.

---

## Why Protocol 30 ("Bell") Matters Here

Long-horizon wealth continuity (10–30+ years) fails on standard smart contracts for three reasons that Stellar Protocol 25–30 directly solves:

1. **Harvest-Now / Decrypt-Later & 30-Year Quantum Risk (`CAP-87`):** Classical Ed25519/ECDSA keys printed on paper for heirs may be vulnerable decades from now. AEON seals each heir to a **NIST FIPS-204 ML-DSA-65** (Level 3, 1,952 B public key / 3,309 B signature) verified natively via Soroban's `env.crypto().ml_dsa_65_verify`.
2. **Beneficiary Privacy Without Trusted Executors (Protocol 25 `BN254`):** Storing heir addresses or percentages in plaintext leaks family wealth structure. AEON verifies a 5-public-input **BN254 Groth16** proof (`circuits/aeon_heir.circom`) binding `(merkleRoot, nullifier, pkHashHi, pkHashLo, shareBps)` on-chain inside `claim_estate`.
3. **Multi-Decade Upgradeability With Owner Sovereignty (`CAP-85` + `CAP-86`):** Every vault deploys via `ContractExecutable::ExternalRef` managed by a timelocked `AeonRegistry` with an independent Guardian veto & 1-tx rollback. When `AeonVault` upgrades from V1 to V2, `CAP-86` sparse deserialization reads V1 storage directly with zero migration (`guardian_delay_secs: Option<u64>` unpacks as `None`), while any owner who prefers immutability can opt out permanently via `pin_to_wasm`.

---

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

All 4 production contracts and 14 end-to-end lifecycle transactions are live and independently verifiable on **Stellar Protocol 30 Testnet** (`https://soroban-testnet.stellar.org`). Full machine-readable receipts are stored in [`deployments/testnet-latest.json`](./deployments/testnet-latest.json).

| Contract | Testnet Contract ID | Compiled WASM SHA-256 |
| --- | --- | --- |
| **AeonRegistry** (`CAP-85`) | [`CCER2E2PDHOF5CBGZ2C3CPJJ6QLXHEPR5Y3FT7R77CDOSLSEE2AB6FME`](https://stellar.expert/explorer/testnet/contract/CCER2E2PDHOF5CBGZ2C3CPJJ6QLXHEPR5Y3FT7R77CDOSLSEE2AB6FME) | `4ca1f188c91bd698aa2cc840d10d5e9589e9defcfaf77b36b5d94763660dab35` |
| **AeonVault** (`ExternalRef`, live V1 → V2) | [`CBUE7NOD2QHNSWPRZ235KNFWMDK3UYCQCFBQV57JWWNAJMUMYYKWBNE2`](https://stellar.expert/explorer/testnet/contract/CBUE7NOD2QHNSWPRZ235KNFWMDK3UYCQCFBQV57JWWNAJMUMYYKWBNE2) | V1: `2da38f35...91bffe3b`<br>V2: `f258b071...1d67e304` |
| **AeonYieldPool** (Blend v2.1 ABI) | [`CDTB3RGUOH6OCK4M5SPA5G5LRVTRKZIGRFZMGBGN4IS62JAWF5S6QUUH`](https://stellar.expert/explorer/testnet/contract/CDTB3RGUOH6OCK4M5SPA5G5LRVTRKZIGRFZMGBGN4IS62JAWF5S6QUUH) | `75211fe3d983188aa943608b236d734cc1f19ded2720818b2d1b10e8a90878ee` |
| **Native XLM SAC** | [`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) | Built-in Testnet SAC |

### Key Verified Testnet Transactions

| Milestone | Transaction Hash | Result |
| --- | --- | --- |
| Deploy `ExternalRef` Vault (V1) | [`de3b4ce1...594c073d`](https://stellar.expert/explorer/testnet/tx/de3b4ce1ed2bd3a5ae96a6da87e5f2ca7fb1af0d98e491a5f51d96fd594c073d) | Vault bound to `AeonRegistry` track (`version = 1`) |
| Supply 5 XLM to Yield Pool | [`7a48d478...f324dd86`](https://stellar.expert/explorer/testnet/tx/7a48d478ddb44128f1de4362bb6b0aa498d36e9c2e11860fd9ecb7a6f324dd86) | Vault supplies tokens via `authorize_as_current_contract` |
| Seal Hidden Beneficiary Root | [`afa2bd4c...e6f7f745`](https://stellar.expert/explorer/testnet/tx/afa2bd4cc83b1f81e506a428dfb5bf13b6dec26cc3962abf903230dbe6f7f745) | 32-byte Poseidon root sealed (`0x0ac13683...`) |
| `secp256r1` Passkey Heartbeat | [`6156d959...09bce6d9`](https://stellar.expert/explorer/testnet/tx/6156d95992a6c0a2adde3c64aecae82d35cd3e365b939edf2062232b09bce6d9) | P-256 signature verified; monotonic nonce incremented |
| Atomic `CAP-85` V1 → V2 Upgrade | [`2d451369...2da71b61`](https://stellar.expert/explorer/testnet/tx/2d451369f840840b64858016c3560bb725ded76c4d83018b622dd99b2da71b61) | Vault flipped to `v2`; `CAP-86` read `guardian_delay_secs = null` |
| Live BN254 Groth16 + `ML-DSA-65` Claim | [`00fcb119...dae525b1`](https://stellar.expert/explorer/testnet/tx/00fcb1192dba3debba518a8a393c6c0bb06aa6dc7825626b4e1e1cd8dae525b1) | **60,000,001 stroops** paid (60% of 10 XLM + yield unwind); fee **0.0128227 XLM** (Ledger `6330472`) |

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

- **Node.js** `>= 22.12.0` and **pnpm** `12.x` (`corepack enable`)
- **Rust** toolchain with `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- **Stellar CLI** `>= 30.1.0` (`brew install stellar-cli` or `cargo install stellar-cli`)

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Build Contracts & Run Full Verification Suite (1 Command)

```bash
pnpm contracts:build
pnpm verify
```

`pnpm verify` runs all four layers end-to-end:
1. `pnpm contracts:test` — **30 Rust unit & adversarial tests** (Groth16, CAP-85/86/87, Blend yield unwind, security hardening)
2. `pnpm sdk:test` — TypeScript strict typecheck + real `ML-DSA-65` + `BN254` Groth16 + `secp256r1` tests
3. `pnpm web:build` — Next.js 15 typecheck and production build
4. `pnpm verify:testnet` — Live read-only RPC verification against our deployed Stellar Protocol 30 Testnet contracts

### 3. Launch the AEON Web Studio (Local UI & Printable Quantum Heir Seal QR Studio)

```bash
pnpm web:dev
```

Open `http://localhost:3000` to:
- Inspect live Stellar Testnet contract state and all 14 verified Testnet transactions
- Build custom beneficiary splits (up to 16 heirs), compute the 32-byte Poseidon Merkle root, and print offline **Quantum Heir Seal** QR cards
- Generate live BN254 Groth16 proofs + 3,309-byte FIPS-204 ML-DSA-65 signatures and run a **1-Bit Tamper Attack** simulation

### 4. Re-Run a Fresh Live Testnet Deployment (Optional)

```bash
pnpm demo:testnet
```

Funds fresh Testnet accounts via Friendbot, uploads all 4 compiled WASMs, deploys `AeonRegistry`, `AeonYieldPool`, and a `CAP-85` `ExternalRef` vault, runs a `secp256r1` passkey heartbeat, executes an atomic V1 → V2 upgrade, claims 60% with a fresh Groth16 + ML-DSA-65 proof, verifies replay & tamper rejection, and updates `deployments/testnet-latest.json`.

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
├── packages/sdk/                     # @aeon/sdk: ML-DSA-65, Poseidon Merkle, Groth16 prover, secp256r1, Soroban RPC
├── apps/web/                         # Next.js 15 AEON Studio & Printable Quantum Heir Seal QR generator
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
| Groth16 Trusted Setup (`aeon_heir_final.zkey`) | **Local deterministic dev Powers-of-Tau** | Sufficient for Testnet verification and reproducibility. Production deployment requires a multi-party ceremony (e.g., Perpetual Powers of Tau + circuit-specific Phase 2). |
| Outer Stellar Transaction Envelope | **Classic Ed25519 fee-payer envelope** | Soroban verifies the heir's `ML-DSA-65` (`CAP-87`) signature inside `claim_estate`, binding `(vault, recipient, nullifier, share_bps)`. The outer transaction fee-payer still uses standard Stellar Ed25519 accounts until native protocol-level PQ accounts exist; any relayer can submit the outer tx without being able to redirect funds. |
| `CAP-88` Sub-Second `closeTimeMs` | **Off-chain ledger header XDR telemetry** | Soroban `env.ledger().timestamp()` exposes whole seconds (`closeTimeMs / 1000`). On-chain inactivity timers operate in whole seconds; `closeTimeMs` is read off-chain from ledger headers for audit receipts. |

---

## License

MIT — see [`LICENSE`](./LICENSE).
