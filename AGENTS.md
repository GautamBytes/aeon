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
2. Run the complete network-connected build, test, and live Testnet verification suite:
   ```bash
   pnpm verify
   ```
   `pnpm verify` executes in order:
   - `pnpm contracts:build`: Compiles all 5 optimized `wasm32v1-none` Soroban contracts.
   - `pnpm contracts:test`: 52 passed, 0 failed (`aeon-groth16-verifier`: 7, `aeon-p30-spike`: 7, `aeon-registry`: 3, `aeon-vault`: 17, `aeon-vault-v2`: 18).
   - `pnpm sdk:test`: TypeScript `tsc --noEmit` exits 0; 7 Node tests pass.
   - `pnpm web:build`: TypeScript `tsc --noEmit` and `next build` exit 0.
   - `pnpm verify:testnet`: Confirms live Testnet state for:
     - `AeonRegistry` (`CBE2HU3NRR2VDDB64OUTE7TFSF3TZYX4KDNSLNV3D7Y7F3F377CVCVUP`, `vault_count increases with each new browser vault`, track WASM matches V2)
     - `AeonVault` (`CCHSWFAMDAV4DEBYGLFMMJXLTEGOUHXM4LJFGUC53L6ANO5FNJ7LHUNI`, `version=v2`, `claimed_bps=6000`, `guardian_delay_secs=5`, Alice nullifier spent)
     - `AeonYieldPool` (`CATLSXYAZQCHVJ3G3C3H3HWBPSKWMLS62K6DZ6DBY6NNY7YNMCFS3IPD`, vault `position_balance=0`)
     - `Groth16Verifier` (`CBMIC2MWZBMIMS4XHKX4SPT3AKRC7SRRJCD5B623DQPMBV2RU5ISVQQG`, live BN254 pairing check returns `true`)
3. Start the local web application:
   ```bash
   pnpm --filter @aeon/web start
   ```
4. Optionally run a fresh end-to-end Testnet deployment (requires network access to Friendbot and `https://soroban-testnet.stellar.org`):
   ```bash
   pnpm demo:testnet
   ```

The guided owner and heir flow is at /. The original technical studio is at /lab. Run the verification guide in .agents/skills/verify-aeon for browser checks. Keep test signing sessions local. Run fresh CLI deployments in isolated clones.
