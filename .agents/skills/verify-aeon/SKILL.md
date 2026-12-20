---
name: verify-aeon
description: Verify the AEON local inheritance and Stellar Testnet browser journeys, separate from the CLI deployment.
---
## Launch
From the repo root use Node 24, pnpm 12.29, Rust with wasm32v1-none, and Stellar CLI 30.1.0. Run `pnpm install --frozen-lockfile`, `pnpm verify` and `pnpm exec playwright install chromium`. Use `pnpm --filter @aeon/web start` for a persistent localhost:3000 instance. Wait for Ready, then run the doctor. Use one production server per checkout. A second build overwrites .next.
## Doctor
`AEON_PORT=3000 node scripts/journey.mjs --doctor` reads the deployed V2 state through the web server. No signing, funding or writes. Check the printed registry against deployments/testnet-latest.json.
## Drive
Run `pnpm verify:browser` after building. This starts the production app on localhost:34873, reads Testnet and exercises mobile, card and proof views without broadcasting. Use AEON_CHANNEL=chrome for installed Chrome. For a running instance use `AEON_PORT=3000 node scripts/journey.mjs --external`. Use `--live` only for approved Testnet broadcasts. This funds three disposable accounts, creates a vault, deposits 10 test XLM, seals 60/40, checks in with a virtual WebAuthn credential, reads a QR in another profile and pays 6 and 4 test XLM to different recipients. Each run creates new public Testnet state. Never use real assets or personal data.
## Evidence
Set AEON_EVIDENCE to a new directory per run. The default is output/verification. Check screenshots, stdout and payout.json including the confirmed Horizon account credit. Keep QR payloads, names, cookies and seeds out of evidence. A green verifier simulation alone cannot establish a payout.
## Cleanup
The helper closes its own browser and server. With --external, stop only the server you launched with Ctrl+C. Keep evidence. Server restarts lose signing sessions. Public transactions remain.
## Helpers
Use `node scripts/journey.mjs --help` for flags. See [features](features/README.md) for expected results.
