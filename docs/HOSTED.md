# AEON on GitHub Pages

The [homepage](https://gautambytes.github.io/aeon/) loads the illustrated owner, heir and guardian interface. The site uses the same React components and styles as the local version. The public build swaps the wallet and proof adapters at build time. The Next.js API routes, server signing sessions and local credentials stay off Pages.

| Route | Purpose |
| --- | --- |
| [My vault](https://gautambytes.github.io/aeon/vault/) | Deposit test XLM, seal shares, check in, renew storage and manage a guardian |
| [Claim a share](https://gautambytes.github.io/aeon/claim/) | Read an individual QR or JSON card in a separate browser profile, rehearse the claim and collect |
| [Guardian](https://gautambytes.github.io/aeon/guardian/) | Check an appointment and request a temporary hold |
| [Evidence lab](https://gautambytes.github.io/aeon/lab/) | Inspect Testnet state, generate disposable samples and verify a proof |
| [Quick demo](https://gautambytes.github.io/aeon/try/) | Switch roles in one tab using separate test accounts |
| [Recovery kit](https://gautambytes.github.io/aeon/recover/) | Download the [single file](https://gautambytes.github.io/aeon/recover.html) before shutdown and use it independently |
| [Results](https://gautambytes.github.io/aeon/evidence/) | Watch the film, inspect receipts, read limitations and download the deck |

## Trust boundaries

Only use fictional Testnet data. Each public app tab holds its own disposable signing key in memory. The navigation controls keep that session alive. Reloading or closing the page discards it. A restored public ID can display ledger state, but cannot authorize new owner operations. Keep the owner tab open and use a different profile for the guardian and each heir. A funded Varial Testnet account can reconnect across sessions.

An optional WebAuthn prompt checks approval in this tab before a disposable wallet check-in. The tab verifies the origin, challenge, relying party, user verification and signature. The temporary Stellar account signs the transaction. This local device prompt does not protect against malicious client code and cannot recover a lost key. Varial uses its own approval flow.

The browser downloads proving assets when needed. Card generation, unlock and proof generation happen on the device. Testnet RPC receives the proof and public inputs for simulation. Claim transactions reveal the destination and amount. The lab uses disposable samples. Do not enter a live inheritance card in the lab.

## Reproduce the site

Install Node 24 and pnpm 12.29.0. Run these commands from the checkout.

```sh
pnpm install --frozen-lockfile
git worktree add --detach ../aeon-media origin/gh-pages
AEON_MEDIA=../aeon-media pnpm web:static
git archive --format=zip --prefix=aeon/ -o dist/aeon/AEON-source.zip HEAD
node scripts/preview-site.mjs
```

Open http://localhost:35446/aeon/. For a source ZIP without Git history, point AEON_MEDIA at the downloaded site folder containing the film, subtitles, PDF and snarkjs source. Without it, the static build still includes the app, lab and portable pages. Copy the source ZIP and release files before publishing. Keep the .nojekyll file.

Run `node scripts/website-test.mjs` with Playwright Chromium, Firefox and WebKit installed. Set AEON_CHANNEL=chrome for installed Chrome. The route tests send read-only ledger queries and proof simulations. See [the verification guide](../.agents/skills/verify-aeon/features/hosted.md) for the live flow.

## Verification on December 20

A hosted-build rehearsal on localhost used new disposable accounts, a virtual WebAuthn authenticator and separate browser profiles. The owner verified an encrypted backup, checked in, replaced the whole plan and retained the wallet across navigation. A previous card failed the new plan check. The heirs received [6 test XLM](https://horizon-testnet.stellar.org/transactions/4b31acbc181bdae30b794dd71ae43fbdbbc6d386659457c39d1eeafc4c642088/effects) and [4 test XLM](https://horizon-testnet.stellar.org/transactions/2786269da9ea0e75bc36fa5fa12ff0bcdd3920d8acd063843ebacf8a59588a2a/effects). A separate vault exercised guardian assignment, a hold and owner revocation. Neither flow used the Next.js signing service.
