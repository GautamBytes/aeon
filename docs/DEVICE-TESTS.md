# Scope 23 | Device and restart checks

20 December 2026 · Tested at d702a4d on this Mac. The earlier Scope 24 study is on hold. This run created public Stellar Testnet transactions with disposable profiles only. No human study, mainnet use, personal wallet access or external release.

## Verified

- **Real deposit with a deliberately lost response.** The browser submitted [10 test XLM](https://horizon-testnet.stellar.org/transactions/917dcb36ca4f2b5d12e27adc4324cc94911a8dce45fdac0243a49400882ae520). The test let the server complete the request, then dropped the response before the browser received it. The UI disabled the deposit button. Check deposit status recovered the funded state. Exactly one deposit request occurred.
- **Check-in.** A virtual WebAuthn authenticator registered and authorized the local owner wallet. The [heartbeat](https://horizon-testnet.stellar.org/transactions/379179f8d1c4ac09db2e95c18cf5e9440bd962b3d037cad0c0c8737b6ff13743) advanced the ledger nonce to 1. This did not exercise a physical fingerprint sensor.
- **Print path.** The production print layout produced two A4 pages. The app decoded the first page in 105 dpi grayscale and 200 dpi color, and the second page in 180 dpi grayscale. All three matched the browser-generated JSON exactly. The second check used the same individual PDF reserved for the manual exercise. No physical paper, glare or camera optics were tested.
- **Server loss.** The original Next.js process was terminated and a new one launched. The original disposable owner could not recover its lost signing key by presenting a public vault ID. This is expected. Use an external wallet for persistent owner access. A saved heir card worked independently.
- **Independent heir.** After restart, a fresh WebKit profile using an iPhone 13 viewport loaded the rasterized card. The browser went offline at card check, retained the card and recovered on retry. The read-only simulation and [actual account credit](https://horizon-testnet.stellar.org/transactions/17969737b8952aa4d59939a8bf1206de6c73602dce1cab67ef1634a596d1aa22/effects) both gave 6 test XLM. A second card passed the membership and remaining-balance check. Four test XLM were left unclaimed at verification time. See [device results](devices/device-run.json) and [mobile capture](devices/mobile-credit.png).
- **External owner.** A disposable SDK signer discarded an unsigned proposal, then approved a new [vault creation](https://horizon-testnet.stellar.org/transactions/10a1513e82d747df28aa87119119913d8bdab7797c74b6bf72e63fe7e7f2d181). A fresh process and a different localhost origin read the vault with no session cookie. The same external signer authorized a [new check-in](https://horizon-testnet.stellar.org/transactions/9cbf14155974564beedad7e20fe9acea2ffc9acd62149ca9964190faa31fa8af). The nonce advanced from 0 to 1. [Public evidence](devices/reconnect.json). This tests the wallet API across process boundaries rather than physical devices.
- **Official extension.** Downloaded [Varial 5.54.0](https://github.com/stellar/freighter/releases/tag/5.54.0) into a temporary profile and verified the published release SHA-256. Clicking Connect Varial opened a new onboarding page. Closing it enabled the button again and displayed the install/unlock guidance. The empty wallet profile made no AEON wallet API requests. No password was set and no terms were accepted. The extension was not installed into a personal profile.

## Three checks for Gautam

1. **Printed handoff.** Open the private one-page test PDF in the separate Scope 23 folder. Use a trusted printer, photograph just the card, and transfer the photo privately back to this Mac. Open [Claim a share](http://localhost:3003/?view=heir) in a fresh profile. Choose the photo, check the card, and rehearse. Expect **4 test XLM**. Stop there to keep the card reusable. Claiming is optional and consumes the card. The PDF itself is for printing, not the image upload field. If no printer is available, a phone photo of the PDF displayed on a different screen is a useful camera-only check. No online QR decoder. Never send the card, photo, private backup, password or recovery words to anyone. Testnet resets or expiry can invalidate the card.
2. **Touch ID.** In a separate fresh Chrome profile on this Mac, use [AEON](http://localhost:3003/) without connecting Varial. Create a disposable vault, fund it with test XLM, prepare and seal the default split, then choose Enable passkey and Check in with passkey. Use the Mac's platform passkey option and Touch ID when offered. Confirm a new check-in receipt and a restarted timer. Report whether macOS used Touch ID or another authenticator. This flow can save a test passkey in the selected credential provider.
3. **Real external wallet.** If you choose to accept the wallet's terms, use the [official extension](https://chromewebstore.google.com/detail/varial-wallet/bcacfldlkkdogcmkkibnjlakofdplcbk) with a dedicated funded **Testnet-only** account. Do not use a wallet containing real assets. Connect Varial in another fresh profile. Check the network before every approval. Open a vault, decline a proposed transaction once, then verify and sign a fresh one. Fund and seal the test vault. Save the public vault ID and keep the card backup private. On another device that already has the same test wallet under your control, open its own local AEON copy, connect that same account, then use My vault → Find a vault by public ID. Confirm the same ID, balance and allocation commitment through the ledger, and sign a new check-in. A separate profile on the same machine is only a partial substitute.

A localhost URL works only on the machine running AEON. On a second computer, unzip the supplied source archive and run the commands below from the extracted aeon folder using Node 24 and pnpm 12.29. No Rust rebuild is required for the browser path. Do not expose the localhost signer to the network.

```sh
pnpm install --frozen-lockfile
pnpm web:build
pnpm --filter @aeon/web start
```

Open the address printed by the server on that machine. If a step fails, report only which step, the browser/device and the error text with credentials removed. No personal identifiers, wallet addresses, biometrics, card images, screenshots of QR codes or secrets are needed.

## Reproduction for maintainers

The scripts print their instructions without broadcasting unless run with `--live`. Each live run writes new public Testnet state. Use only with permission. Start with a production web build, Playwright WebKit and Chrome, qpdf and pdftoppm. The device runner restarts only its own server. It removes temporary PDFs and rendered card pages when the test finishes. An optional private output path must be a new directory outside the checkout. It is not required for automated checks.

```sh
AEON_CHANNEL=chrome node scripts/device-trial.mjs --live
node scripts/reconnect.mjs --live
```

The default ports are 36223 and 36231–36232. AEON_EVIDENCE selects the output directory. The second script uses an SDK key in memory. Neither script needs a real extension or physical device. On a timeout, check the transaction history before creating another test. One earlier harness attempt created a separate empty disposable vault before its local transaction-hash formatting assertion failed. The comparison was corrected to hex, and the complete rerun passed.

## Follow-up · Mac and phone-camera checks

On December 20, the owner completed the passkey prompt on the Mac. The [owner heartbeat](https://horizon-testnet.stellar.org/transactions/143dbd41cc06144b11afb673b84d830022df4f7fa65e634f511d0166e20d86f1) advanced the counter from 0 to 1 and reset the deadline by five minutes. The ledger verifies the owner transaction. It does not identify the biometric method.

In a different vault, AEON initially rejected a 3000 × 3000 phone photograph of the screen because its 11,619,106 bytes exceeded the 8 MB input limit. The updated reader allows photos up to 25 MB, keeps individual JSON files limited to 16 KiB, and retries at reduced resolutions locally if no QR is detected. Chrome, Firefox and WebKit decoded the original file. Chrome matched the card to the sealed allocation and simulated 4 test XLM. The follow-up ledger read still showed 60% claimed and the 40% credential unspent. [Redacted rehearsal result](devices/phone-rehearsal.json).

The photo was of a display, not a physical print. No photo or credential is part of the evidence. [Varial verification](devices/VARIAL.md) passed on one Mac with the official wallet. A second physical device remains untested. Never use these test credentials for real assets.
