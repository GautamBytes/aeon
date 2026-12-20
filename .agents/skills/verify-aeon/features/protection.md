# Protected card and backup verification

After the frozen install, run `pnpm verify` and `pnpm verify:wallet`. Use `pnpm storage:status` for a read-only comparison. The end ledgers are observed. Calendar estimates depend on recent close times. No automatic renewal occurs.

## No ledger writes

- `node --test packages/sdk/src/protection.test.ts apps/web/src/lib/storage.test.ts` checks crossed codes, missing and swapped keys, ciphertext modification, file purpose, backup recovery, CLI redaction and storage boundaries.
- `node scripts/recovery-test.mjs --protected` checks validation from a generated encrypted QR before any network call. It uses Chrome, WebKit and Firefox. Add `--chromium` for CI. Run without `--protected` for compatibility.
- In the demo, turn protection on before choosing the live button. Plain mode remains the default. Never enter personal data or production credentials.

## Disposable Testnet writes with explicit authorization

Set AEON_EVIDENCE to a fresh private folder. Run these only against a disposable verification deployment.

- `AEON_CHANNEL=chrome pnpm verify:protected --live` starts a fresh production server on localhost:35333 or AEON_PORT. It funds a vault, prepares coded cards and separate key files, rehearses the downloaded backup, checks the five storage entries, requests renewal for the test vault and its shared registry, restores the backup, replaces the cards and checks that the earlier card fails. The new printed-layout QR pays 6 test XLM in a separate browser. The CLI takes a code via stdin, quotes and pays the other 4. Confirm the two Horizon credits, masked screenshots and zero balance.
- `node scripts/portable-test.mjs --live --protected` uses code-only cards in a single browser, rejects the other heir's code and checks both payments.
- `node scripts/recovery-test.mjs --live --protected --existing` downloads both encrypted cards and key files, closes the server and first browser, then checks the saved recovery file with two new browsers and an independent recipient. Verify 5.5 and 4.5 test XLM and refusal of the spent card.

The harness removes private downloads on teardown. Retain only public receipts, aggregate results and masked imagery. Use a new credential set for every run.
