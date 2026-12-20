# AEON · Testnet evidence · 20 December 2026

[Interactive replay](https://gautambytes.github.io/aeon/evidence/#replay) · [Captioned film](https://gautambytes.github.io/aeon/AEON-film.mp4) · [Saved receipts](evidence/receipts.json)

## Storage renewals on 20 December 2026

Both CLI demonstration vaults retained their configurations and balances. These limits are ledger numbers. The calendar estimate at renewal was 19 January 2027. Check again with `pnpm storage:status`. Testnet resets can erase deployment state.

- [Original vault renewal](https://horizon-testnet.stellar.org/transactions/c254b2d6c82125e7441a87639eeb17a9f4381119ec1f126b46c2278e8e503b4b) · `CCHSWFAMDAV4DEBYGLFMMJXLTEGOUHXM4LJFGUC53L6ANO5FNJ7LHUNI` · live through ledger 6,869,679.
- [Updated vault renewal](https://horizon-testnet.stellar.org/transactions/12b8a28791a6bec66837a665061412b1885e621611c08cb49e4716c539f4d091) · `CAAZWSHF46SWY7FEVAJDLLSWFO376EG5KBG3OAQHN3LG6RU5JMKLQOW2` · live through ledger 6,869,681.

[Protected shutdown trial](PROTECTION.md) · [Competing claims and late transfers](financial-checks.md)

## Original main rehearsal

The owner created `CA3PHIWILGTAYQDK5O7RHLXS4MVSSBDJKPMGPGJUBNIMY2YY4R3RGZWF`, deposited 10 test XLM, sealed a 60/40 plan and refreshed the page. The same session regained control and imported the private card backup. A virtual WebAuthn credential authorized a local wallet check-in. Another browser profile loaded the QR, the independent CLI verified membership while locked, and the browser simulated the payout after unlock. Horizon confirmed separate 6 and 4 test XLM credits. The owner saw 100% claimed and a zero balance. The first credential could not be reused.

## Guardian and replacement trial

A separate owner assigned a guardian, applied a five-minute hold through the guardian profile, revoked it, renewed vault storage and reissued all credentials at 55/45. The earlier card failed the live plan check. The independent CLI used the replacement and collected 5,501 stroops from the 10,003-stroop test deposit. The other 45% was intentionally left unclaimed in this second trial.

## Receipts

- [Create vault](https://horizon-testnet.stellar.org/transactions/e123cc23c7a980ef57d6bba5b3bf8a565755a8d997527c80877489bfbf005511)
- [Fund 10 test XLM](https://horizon-testnet.stellar.org/transactions/8c6f49269e8d6521330d6e40369062dcfd31bb6a0a2320928541b6554cc1874a)
- [Seal shares](https://horizon-testnet.stellar.org/transactions/b811cd9f3122cd566f743a996177bf71102f4a3b96ba853cd48fdd64ace3ab41)
- [Check in](https://horizon-testnet.stellar.org/transactions/4b2f382552227e326bfe17e663d3bdce9bb99ddb917cb21f1f433dea426ef6c3)
- [Collect 6 test XLM](https://horizon-testnet.stellar.org/transactions/533a0f72f983129490163596bf0c12b1981e62c97169e9e71c60952c838de30a/effects)
- [Collect 4 test XLM](https://horizon-testnet.stellar.org/transactions/8cf62875a6b918f780713cf97b1b2b1747aa5abca2d931f5377cb411251e3bdd/effects)
- [Guardian hold](https://horizon-testnet.stellar.org/transactions/684900823506ff70a17a06901f11046bb74618d1377f05b1471f865d8c64d8fe)
- [Revoke guardian](https://horizon-testnet.stellar.org/transactions/ee8965d0d562ed353d7b84850ac7877ff58188182d43dbaefb76683d76ff0592)
- [Renew storage](https://horizon-testnet.stellar.org/transactions/b9fd784a7dcaf68d5e33acf914e18e4c362ffbdd74b1ac527b85a66d54e86a63)
- [Replace cards](https://horizon-testnet.stellar.org/transactions/1f1d939df2f5544bf7494bff61ca4b194f5ffcd0b8a8e05404528829faf9c93e)
- [Independent CLI payment](https://horizon-testnet.stellar.org/transactions/71abe0b160afd97ea24a97adaa03c258ad99f39c518c1ea926d8d16c901b4f25/effects)

## Limits

These are synthetic profiles. The QR was read from a rendered image. The external signing integration used a generated Testnet key in a separate run. A later [Varial extension trial](devices/VARIAL.md) verified five signed owner transactions and same-browser reconnection. No second-device restoration, human adoption, hosted CI or mainnet coverage is claimed. The previous Testnet deployment is recorded separately in deployments/testnet-legacy.json. Testnet receipts may expire.
