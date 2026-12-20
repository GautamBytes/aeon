# AEON full orbit plan

The target is a judge who can fund a Testnet estate and a second person who can recover a share using a printed card. A perfect score is a goal. Only an independent judge can award it.

| Scope | Deliverable | Observable acceptance |
|---|---|---|
| 1 · Reproducibility | All Rust artifacts and CI | Frozen install and pnpm verify succeed in a clean checkout |
| 2 · Correctness | Invalidate stale state | Edited shares disable printing and changed input clears proof. All tabs fit 390px |
| 3 · Owner | Disposable Testnet wallet and live vault | New public account, contract ID, deposit receipt and matching balance |
| 4 · Check-in | Sealing and WebAuthn | Check the stored root and use the passkey to authorize an owner heartbeat. Verify a new deadline |
| 5 · Inheritance | Local card keys and independent redemption | Separate browser reads QR, checks the live root, waits and collects an exact share. Confirm credit independently |
| 6 · Experience | Plain-language guided flow and evidence lab | Keyboard navigation, phone viewport, printable cards, recovery guidance, inspectable transactions |
| 7 · Adoption | Wallet partner brief, validation protocol and submission kit | Record real interviews and unaided trials separately. Never infer demand from automated runs |
| 8 · Rehearsal | Repeatable verification and evidence | Clean run, invalid inputs, known receipts, mobile, WebAuthn, live settlement and duplicate protection |

Working product (30) depends on 1–6 and 8. Innovation (25) depends on demonstrating the portable credential and live settlement together. Market fit (25) needs evidence from real users in 7. Code quality (20) depends on reproducibility, safe defaults and regressions.

## Boundaries

Keep owner actions, receipts and card generation in order. Test the independent build, browser and ledger layers in isolation before integration. A browser-only wallet would put every transaction signature on the device but requires an installed wallet or persistent key custody. A remote custodian would gain control of the estate. For the local rehearsal use an ephemeral loopback Testnet wallet, standard WebAuthn gating for check-ins, and local beneficiary key generation and signing. The local prover sees private witness data. The CLI preserves the separate contract P-256 path. Browser-generated cards never need to transfer their secret seed to a service. No mainnet use, real personal information, public hosting or prize claims.

## Second pass

| Scope | Verification and status |
|---|---|
| 11 · Payout precision | Reject the first claim under 10,000 stroops. Enforce positive payouts, preview the snapshot split and give the last heir the exact remainder. Rust regressions cover top-up and reverse ordering. |
| 12 · Resume | Restore controls from chain state and an active wallet. Restore cards only from an explicit private backup. |
| 13 · Wallet | Varial integration and externally signed Testnet transactions. [Varial verification](devices/VARIAL.md) passed in Chromium. A second physical device remains untested. |
| 14 · Replacement | Reseal the entire split before any payout. A superseded card fails the live root check. |
| 15 · Dashboard | Inspect allocation, deadline, calendar event, receipts and storage lifetime. |
| 16 · Guardian | Appoint, apply one bounded hold and revoke. The guardian cannot choose a recipient. |
| 17 · Independent recovery | Run the local CLI without Next.js. Compare the live credit to its estimate. |
| 18 · Rehearsal | Verify a card during the waiting window. Simulate the actual payout after unlock before signing a transaction. |
| 19 · Maintenance | Renew active vault and registry storage. Archived-state restoration, code lifetime and Testnet resets require separate operator work. |
| 20 · Validation | Use /study with consent and the wallet kit. Human trials remain pending. |
| 21 · Verification | Clean builds, automated browser trials and optional Testnet tests. Hosted CI has not been run. |
| 22 · Release | Local captioned walkthrough, read-only evidence site and submission draft. No publishing or outreach. |
