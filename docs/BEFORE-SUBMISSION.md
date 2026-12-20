# Verify AEON from a clean checkout

1. Follow [the demo instructions](../README.md#how-to-run-the-demo). The interactive signing service runs on localhost only.
2. Check the published [film and receipts](https://gautambytes.github.io/aeon/) without connecting a wallet. Use the [local records](evidence/receipts.json) if Horizon history expires.
3. For a full build use the tool versions in the README. Run `pnpm verify`, `pnpm exec playwright install chromium`, `pnpm verify:browser` and `pnpm verify:wallet`.
4. Compare the [two credits](RESULTS.md) against the main vault. The upgrade, guardian and extension examples are separate trials. Never publish card files, raw backups or session secrets.

Only use free Testnet assets. See [limitations](../SECURITY.md) and the [device checks](DEVICE-TESTS.md).
