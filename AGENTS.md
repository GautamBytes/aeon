# AGENTS.md — AEON Verification Reference

This file documents the build, test, and verification commands for the AEON repository.

## Workspace Layout

- `contracts/groth16-verifier`: Soroban BN254 Groth16 verifier (`aeon-groth16-verifier`).
- `contracts/aeon-vault`: V1 living trust vault (`aeon-vault`).
- `contracts/aeon-vault-v2`: V2 living trust vault using CAP-86 sparse deserialization (`aeon-vault-v2`).
- `contracts/aeon-registry`: Governed CAP-85 `ExternalRef` fleet registry (`aeon-registry`).
- `contracts/yield-adapter`: Blend v2.1-compatible `submit()` ABI yield pool (`aeon-yield-adapter`).
- `contracts/p30-spike`: Protocol 30 CAP-85/86/87 and BN254 host benchmarks (`aeon-p30-spike`).
- `circuits/aeon_heir.circom`: Circom 2.1.9 depth-4 Poseidon Merkle + share + nullifier circuit; precompiled artifacts live in `circuits/artifacts/`.
- `packages/sdk`: TypeScript SDK (`@aeon/sdk`) and Testnet scripts (`scripts/demo_testnet.ts`, `scripts/verify_testnet.ts`).
- `apps/web`: Next.js 15 UI (`@aeon/web`) exposing `/`, `/api/deployment`, `/api/plan`, and `/api/prove`.
- `deployments/testnet-latest.json`: Persisted Stellar Protocol 30 Testnet contract IDs, WASM hashes, and transaction hashes.

## Verification Commands

1. Install workspace packages:
   ```bash
   pnpm install
   ```
2. Build all optimized Soroban WASMs (required before `aeon-registry` tests, which embed `aeon_vault.wasm` and `aeon_vault_v2.wasm`):
   ```bash
   pnpm contracts:build
   ```
3. Run the complete offline + live Testnet verification suite:
   ```bash
   pnpm verify
   ```
   Expected results:
   - `cargo test --workspace`: 30 passed, 0 failed (`aeon-groth16-verifier`: 7, `aeon-p30-spike`: 7, `aeon-registry`: 3, `aeon-vault`: 13).
   - `pnpm sdk:test`: TypeScript `tsc --noEmit` exits 0; 2 Node tests pass.
   - `pnpm web:build`: TypeScript `tsc --noEmit` and `next build` exit 0.
   - `pnpm verify:testnet`: Confirms live Testnet state for `CCER2E2PDHOF5CBGZ2C3CPJJ6QLXHEPR5Y3FT7R77CDOSLSEE2AB6FME` (`vault_count=1`) and `CBUE7NOD2QHNSWPRZ235KNFWMDK3UYCQCFBQV57JWWNAJMUMYYKWBNE2` (`version=v2`, `claimed_bps=6000`, `guardian_delay_secs=5`, Alice nullifier spent).
4. Start the local web application:
   ```bash
   pnpm web:dev
   ```
5. Optionally run a fresh end-to-end Testnet deployment (requires network access to Friendbot and `https://soroban-testnet.stellar.org`):
   ```bash
   pnpm demo:testnet
   ```
