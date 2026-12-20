# AEON | Stellar Hacks Full Orbit

## Short description

Give each beneficiary a private card instead of a wallet recovery phrase. A Stellar vault holds test XLM and a commitment to the split. The owner can restart a timer by checking in. After inactivity, each heir can prove their share and collect it from another browser.

## Who it helps

A Stellar holder may want to leave different amounts to relatives who do not have wallets yet. Each can receive a private card before choosing a destination account. AEON makes this handoff testable while the owner can still correct mistakes. An optional wallet integration could bring that rehearsal into an existing recovery flow.

[Published research](problem-evidence.md) supports investigating the problem. Our evidence is a working Testnet demonstration. We make no claims about adoption, partnerships or willingness to pay.

## What to show

Other projects such as [Lattice Will](https://github.com/Afar88/lattice-will) and [Lifeboat](https://github.com/dotandev/lifeboat) also use timed inheritance. Show two separate [ledger credits](RESULTS.md), replacement of a card, and [recovery after a server restart](DEVICE-TESTS.md). Explain that a copied card is a bearer credential.

## The demonstration

1. Open the owner view on localhost. Start a one-minute Testnet vault and deposit 10 test XLM. Explain that Friendbot supplies free test tokens.
2. Add fictional beneficiaries at 60% and 40%. Edit a split to show why a stale card cannot be issued. Restore the split, seal the commitment and save one card privately.
3. Enable a passkey and check in. The browser verifies user presence with the local service, which signs the owner transaction. Show its hash and the restarted timer.
4. Open an independent browser profile. Load the first card and show the remaining wait. Keep the QR and JSON off camera. Explain that possession grants access, so copies matter.
5. Claim 6 test XLM after expiry. Open the transaction on Horizon and inspect the account credit. Try the same card again and refresh the owner view. A single claim is visible on both sides.
6. Show the evidence lab separately. The baseline CLI run includes a governed vault upgrade, a software P-256 heartbeat and the unwind of a Blend-compatible test pool. The interactive browser run uses the upgraded registry and a plain test XLM deposit.

## Recovery and continuity

Reload the owner dashboard and import a private backup. The status is read from the ledger. A lost card can be replaced by rotating the full plan before the first payment. A designated guardian can delay the opening but cannot redirect value. Our independent recovery tool can verify a card, estimate its payout and submit from the command line without a running web server.

## Why Stellar

Soroban checks a Groth16 membership proof against the sealed allocation, verifies a recipient-bound ML-DSA-65 signature and marks a share spent in the payout transaction. Only the root is required to seal the split. The recipient and claimed share become public when paid. The browser keeps card signing seeds local. A trusted local prover still processes private witness inputs. The protocol's outer account signatures remain standard Stellar signatures.

## Important limits

Only use the deposit flow. A direct transfer after payments start goes to the last claimant along with any rounding remainder. The CLI can operate independently of the website but still requires the project, a private credential, an active Testnet destination and the network. The disposable signer is a local demonstration. The current extension integration is Varial, formerly Freighter. A separate [extension verification](devices/VARIAL.md) confirmed five signed owner operations including a check-in after reconnecting. The walkthrough predates that SDK update.

## Evidence and release checklist

- Include the repository URL after publication and pin the judged revision. Provide the README, license, security notes, verification guide, live receipts and demo. Use [the market brief](HACKATHON-MARKET.md) to distinguish assumptions from evidence.
- Verify the [organizer page](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) for the live cutoff, registration, current submission fields and eligibility. The saved research recorded 29 December 2026 20:00 UTC. Allow time for any changes.
- Recheck live state just before submission. A Testnet reset or expired contract state can invalidate older receipts. Never publish a real card, wallet secret, unredacted QR, or a hosted version of the local signer.
- State the limits: Testnet prototype, no external security audit, no human adoption claims, no legal determination of inheritance, no mainnet deployment. No submission has been sent by this workflow.
