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

## Release checks
- The default browser checks also exercise the local /study form with synthetic input. Do not count the result as a person.
- Run pnpm verify:wallet for read-only session, live vault and unsigned preparation checks. No extension is required. To verify a real extension, manually connect a funded Varial Testnet wallet, confirm the displayed address and inspect the operation before signing.
- The main --live journey includes minimum input, resume, backup recovery, an independent CLI quote and a non-paying simulation. Check both credits and the final zero balance on the dashboard.
- With separate approval for public Testnet writes, run node scripts/guardian.mjs --live. Use its own port, default 34978, and isolated evidence folder. It rotates credentials and submits a real CLI claim after a guardian hold and revocation. Run the external signer check from apps/web with AEON_LIVE=1 ../../packages/sdk/node_modules/.bin/tsx --test src/app/api/estate/signing.test.mts. This uses a disposable SDK signer, not a browser extension.

## Motion and layout
Run `AEON_PORT=3000 node scripts/visual.mjs` against a running local production build, with AEON_CHANNEL=chrome if using installed Chrome. Use a dedicated AEON_EVIDENCE folder. The script never funds accounts. It checks button and hover feedback, the keyboard-accessible courier note, motion preference persistence, reduced motion, the lab and viewport widths from 320 to 1440. Set AEON_RECORD=1 to capture a session video. Do not include private cards in captures.

## Cross-browser audit

Run `pnpm exec playwright install firefox webkit` and use installed Chrome or set AEON_CHANNEL=chromium after installing Playwright Chromium. With the production server already running, use `AEON_PORT=3000 pnpm verify:compat`. The helper checks nine views per engine with axe-core. It injects a read failure in the lab and simulates a dropped deposit confirmation at a local API boundary. No funds are sent. Keep the per-engine JSON files. A passing WebKit run is separate from native Safari verification.

## Field notebook
Run `AEON_CHANNEL=chrome node scripts/study-check.mjs` at the project root with Playwright Firefox and WebKit installed. This runs synthetic local form checks, including an isolated in-memory consent branch. The only exported test file is practice mode and is discarded at browser teardown. No study counts or participants are produced. See [field notebook](features/study.md).

## Scope 23 restart verification
See [device checks](../../../docs/DEVICE-TESTS.md). Use node scripts/device-trial.mjs and node scripts/reconnect.mjs without flags to print help. The --live switch creates public Testnet state. Keep prints and credentials outside the repository and evidence. Use separate unused ports. The handoff test intentionally drops a deposit response after it has succeeded, restarts its isolated server, and leaves a second test share unclaimed. Testnet state is temporary. The extension onboarding check is separate. Never equate SDK, viewport, virtual authenticator or PDF tests with physical device acceptance.

## Standalone Testnet tools

See the [portable verification guide](features/portable.md) for the single-file modes. These tools must work from file URLs without the local signer or hosted assets.

## Protected handoff

[Protected cards and storage](features/protection.md) covers file encryption, credentials, wrong-file rejection, backup rehearsal, replacement and Testnet storage estimates. Never put unlock codes, key files or owner passphrases in a report or screenshot.

For the GitHub Pages build and separate browser adapters, see [public website verification](features/hosted.md).
