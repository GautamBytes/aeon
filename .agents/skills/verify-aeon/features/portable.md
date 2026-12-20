# Standalone rehearsal

Run `pnpm portable`. Open `apps/web/public/portable/try.html` directly in a browser. The start page needs no network, server, extension or credentials. Select the offline simulation, open Alex's card, simulate payment, try the card again and pay Sam. The final balance should be zero.

Run `node scripts/portable-test.mjs` for the network interruption, mobile and replay checks. With no flags this intercepts Friendbot and uses a simulation. For CI, pass `--chromium`. With explicit authorization use `--live` to create three disposable accounts, create and fund a vault, seal the split and settle both payments. Check both Horizon credits. Live mode uses free Testnet funds and writes public transactions. Do not retain downloaded private cards after testing. Closing the tab discards wallet keys. No browser state is required to view the receipts.

## Recovery after shutdown

The second output is `recover.html`. Keep it offline and separate from the private card. Open in a current browser, import a single JSON file or QR image, select a temporary or already funded Testnet account, choose Verify offline and disconnect any local server. No account or ledger access occurs until you choose Check on Stellar. Inspect the destination and expected payout. Claim only with approval.

Use `node scripts/recovery-test.mjs` to check generated QR images, malformed cards, changed shares and zero external traffic before connecting. The default needs Chrome, Firefox and WebKit. Pass `--chromium` for one Playwright browser. With explicit approval, `node scripts/recovery-test.mjs --live` serves the portable demo on a temporary loopback port, creates a 55/45 split, downloads two private cards and the kit, closes the browser and stops the server. It then opens the kit on disk in three separate sessions. It verifies the first payment, rejects a spent card and pays the other card from a generated QR image. The harness removes its private downloads and leaves public payment receipts and screenshots under AEON_EVIDENCE. Never use a personal wallet.

Add `--existing` to the live recovery test to check an independent, funded Testnet destination for the second payment. The test creates a new disposable G address and checks the credit against that exact address. It also verifies the closed balance and claimed basis points directly.
