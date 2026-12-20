# Standalone rehearsal

Run `pnpm portable`. Open `apps/web/public/portable/try.html` directly in a browser. The start page needs no network, server, extension or credentials. Select the offline simulation, open Alex's card, simulate payment, try the card again and pay Sam. The final balance should be zero.

Run `node scripts/portable-test.mjs` for the network interruption, mobile and replay checks. With no flags this intercepts Friendbot and uses a simulation. For CI, pass `--chromium`. With explicit authorization use `--live` to create three disposable accounts, create and fund a vault, seal the split and settle both payments. Check both Horizon credits. Live mode uses free Testnet funds and writes public transactions. Do not retain downloaded private cards after testing. Closing the tab discards wallet keys. No browser state is required to view the receipts.
