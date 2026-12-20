# Testnet rehearsal · 20 December 2026

[70-second captioned walkthrough](evidence/AEON-walkthrough.mp4) assembled from the browser run. Private QR codes and pasted text are masked.

## What happened

Three isolated Chromium profiles used the production build at d6b5108. The local wallet funded a new vault, issued a 60/40 plan and confirmed a check-in authorized with a virtual WebAuthn authenticator. The first heir loaded the rendered QR image. The second loaded a JSON card. Each used a distinct disposable recipient. The original account's balance in the vault moved from 10 to 4 to 0 test XLM.

| Action | Public Testnet proof |
|---|---|
| Create | [Deploy vault](https://horizon-testnet.stellar.org/transactions/aa2493293ee92f2705cad6aa6cd787e1e81d0505d70fb774a415bf7b268a501b) |
| Fund | [Deposit 10 XLM](https://horizon-testnet.stellar.org/transactions/b97fc5df274eb4a0789d1899cc77e5914413c649b2782f4cd63681a9cd7ff151) |
| Seal | [Commit split](https://horizon-testnet.stellar.org/transactions/e5f3877ed36a76f37c78387c07c2882563cf1b317d2bf668422ece34165c521b) |
| Renew | [Owner heartbeat](https://horizon-testnet.stellar.org/transactions/ba63423d2d8d8764dd8363d78c4ed650c54690892bd81ecedd3cdaa20642bf7a) |
| First heir | [6 XLM credit](https://horizon-testnet.stellar.org/transactions/0519a561686dbd181828da0da0209966299a4ae9e930e686ef4599c5a04e9409/effects) · [record](evidence/payout.json) |
| Second heir | [4 XLM credit](https://horizon-testnet.stellar.org/transactions/62b9098584354972a9c5f66c062461572a4f11bff204231622f8e889711d471c/effects) · [record](evidence/second.json) |

The app blocked the first card on reuse. The test checked for both raw seed strings and a distinctive label in outgoing POST bodies. It found none. This narrow check is not a security audit. The local prover sees private path, salt and share data. The test used a rendered QR image, not a physical camera. The automated profiles do not count as user interviews or adoption.

## Reproduce

Run the [verification guide](../.agents/skills/verify-aeon/SKILL.md). The fresh install, 31 Rust tests, 4 SDK tests, web build and baseline Testnet assertions passed locally. The 390px mobile checks covered all lab tabs, invalid shares and removal of stale proof and card output. GitHub-hosted execution has not been observed. The on-chain state is temporary and the browser rehearsal will create different addresses and hashes each time.
