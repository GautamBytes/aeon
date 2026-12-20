# Owner

## Sub-features
Set allocations, seal a root and reset the timer

## How to get to it (user POV)
Home → Create a vault → Open Testnet vault → Deposit test XLM

## Driving it with Playwright
--live prepares cards, changes a share, requires a new plan, seals it, enrolls a virtual passkey and checks in. Read the hash links and countdown.

## Gotchas
Save the private backup, reload, resume the owner session and verify card import. Server sessions expire after two hours. Friendbot and the deployed registry must respond.

## Illustrated setup
The three interval tiles expose aria-pressed, and the amount presets update the editable XLM field. Verify the progress tracker moves from the alarm clock to the coin, the allocation envelope and finally the safe. The first step exposes Find a vault by public ID below the primary action.

After a production build, run `node scripts/journey.mjs --live --drop-seal` with disposable Testnet approval. This withholds one successful seal response, checks the on-chain plan before resuming and asserts exactly one seal. A pending transaction hash should be checked directly before any further action. Use `node packages/sdk/scripts/settlement.ts --live` for the separate late-transfer and competing claim trial. See docs/financial-checks.md.
