# Stellar Hacks Full Orbit · Field review

**20 December 2026 · AEON baseline b63cebc**

**Lead with private allocation and independent recovery.** At least two other public Full Orbit projects describe inheritance after inactivity. One supports multiple heirs and personal letters. Another demonstrates family recovery after losing a card. A timer or a post-quantum signature alone cannot carry the novelty claim.

Suggested opening for the judges:

> Give two people different shares without publishing a family directory. Each can check a card before the deadline, then collect just their share independently. Follow both account credits and the final zero balance. In a second trial, see an old card rejected and its replacement paid without the website.

Link directly to the [two-credit rehearsal and replacement receipts](RESULTS.md). Clarify that each card is a bearer credential. An address and share become public at payout, and the local web prover receives private witness inputs. A share proves entitlement under the contract, not legal identity or death.

## What the event requires

| Question | Finding and confidence |
|---|---|
| Format and prize | Online, open theme, 14–29 December 2026, $10,000 in XLM across ten prizes. [Rise In](https://www.risein.com/programs/stellar-hacks-full-orbit) and [event listing](https://www.hackathonradar.com/database/hackathon/stellar-hacks-full-orbit-2026). |
| Exact closing time | The December 19 organizer-page capture showed **30 December, 1:30 am IST**. [DevConnect](https://devconnectplatform.com/posts/8c896594-0aa0-4d11-bc0f-5e03493b788c) independently lists 29 December, 20:00 UTC. Recheck the [DoraHacks countdown](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) before relying on it. Target December 28 IST for submission. |
| Eligibility | The December 19 review of the [rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules), marked updated December 9, recorded solo or team participation, minimum age 18 and local majority. India was not listed among excluded jurisdictions. Individual restrictions and local eligibility still apply. The capture recorded a 14-day verification and tax-document window for the winning payee. No individual eligibility or registration is confirmed here. |
| Submission | A public source repository, working Stellar Testnet or mainnet implementation, clear instructions and verifiable references. Include setup, a launch command, tested revision, IDs and receipts, and label limitations. Video is optional. Only work in the submission window counts. Review third-party attribution and keep secrets out of revision history. [Event brief](https://www.hackathonradar.com/database/hackathon/stellar-hacks-full-orbit-2026) and [organizer rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules). |
| Field visibility | The [Builds tab](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/build) was organizer-private in the December 19 snapshot. It showed 427 builds and 1,255 hackers. Those counts are historical. No reliable current count, number of eligible entries or win probability is available. |

The live organizer detail, rules and build pages could not be reopened with the research browser on December 20. Organizer-specific statements above draw on the December 19 Antigravity browser report (00:40 IST, record 479621d4-90c4-446a-902c-9e1f97e403f9). Recheck the portal at release. The local-only preference means the public-source requirement is still outstanding.

## Current public comparators

On December 20 I searched public GitHub repository READMEs for [Full Orbit, Stellar and inheritance](https://github.com/search?q=%22full+orbit%22+stellar+inheritance+in%3Areadme&type=repositories), then checked related terms including heirs, dead man and post-quantum. These four authors explicitly identify their project with Full Orbit. Their public READMEs describe implementation intent. They are **not confirmed DoraHacks entrants or rankings**. Search misses private repositories and entries using other wording. Dates below are commit dates in UTC.

| Pinned project | Closest overlap or advantage | Implication for AEON |
|---|---|---|
| [Lattice Will, Dec 19](https://github.com/Afar88/lattice-will/tree/42ec00332714d36cb53d6a2c4766a001c35e3198) | Five heirs, allocated shares, inactivity timer and heir kits. Also describes owner recovery words, optional kit encryption, sealed letters and split or takeover. | The closest direct comparison. Show exactly what is hidden before a claim. Demonstrate independent receipts, a changed split and CLI collection. AEON's [editor](../apps/web/src/components/Estate.tsx) allows 16 heirs, but the verified browser run used two. Never imply that all 16 recovered in a live trial. |
| [Lifeboat, Dec 17](https://github.com/dotandev/lifeboat/tree/0a4ca535db1329e4bb47df8e5d3c96b736055a4f) | An heir can take control after silence. A separate family recovery process uses a guardian threshold and delay to replace a lost card. | Be explicit that AEON's guardian can buy time, not choose recipients or recover lost signing keys. Show the owner rotating all cards before the first payout. |
| [Family SafeWord Vault, Dec 20](https://github.com/xkreyss-arch/family-safeword-vault/tree/6ab9adfd072d4f8e78469e363e7c3a648b9f35c3) | Family emergency transfers using a two-of-three threshold, mandatory delay, individual veto and capped release. Reports a Freighter run. | Distinguish a guardian's bounded delay from a guardian-authorized release. Put the actual wallet and physical-card trial on the critical path for extra evidence. |
| [VEIL-30, Dec 16](https://github.com/zlx2/veil-30/tree/f075a92c132190716b9b644c28779345ffcf9b81) | Institutional settlement combining post-quantum authorization, zero-knowledge proofs and a zero-wallet demo. Different customer, adjacent technology. | Lead with what each person can do. Show one account credit and the ability to recover outside the host app before listing protocol features. |

I queried two author-linked public Horizon receipts on December 20. [Lifeboat](https://horizon-testnet.stellar.org/transactions/2219600f0222bd737f8104566cb2b056e2ca36b10612f86b1c4291e639dba9d4) returned success at ledger 6,277,076 and [Family SafeWord](https://horizon-testnet.stellar.org/transactions/49f6fd9904725b437a44d719d6ab0b9be72456ba9484a512260d14fc5ce61cb1) returned success at 6,275,066. This verifies successful transactions, not authorship, every advertised feature or the complete user journey. No competitor code was executed.

## Earlier winners and what to learn

Placements below come from the December 19 organizer-page review (01:05 IST, record bdd4246a-6e76-4dee-a164-8d47a6912ea7). Current repository checks corroborate features, not judging motives. The recommendations are our interpretation.

| Edition | Prior winner | Application to AEON |
|---|---|---|
| [ZK Gaming, February 2026](https://dorahacks.io/hackathon/stellar-hacks-zk-gaming/winner) | [Chickenz.io](https://dorahacks.io/buidl/39887), first. Game actions led to verifiable on-chain results. | Show the actual card handoff and final credit in one sequence. A green proof badge alone leaves the outcome ambiguous. |
| [Agents, April 2026](https://dorahacks.io/hackathon/stellar-agents-x402-stripe-mpp/winner) | [Cards402](https://dorahacks.io/buidl/42819), first. A concrete outcome for agent payments. [Independent catalog](https://github.com/trionlabs/awesome-stellar-ai) lists it among the winners. | Identify the user as a wallet holder leaving a split to two independent heirs. Ask wallet teams whether account onboarding and ongoing support are feasible. |
| [Real-World ZK, July 2026](https://dorahacks.io/hackathon/stellar-hacks-zk/winner) | [Wraith](https://dorahacks.io/buidl/46348), first, linked privacy proofs to a working [trading flow](https://github.com/poki-tcg/wraith/tree/fba6c96cdede0b00bc6997a2914eb82fd8be21ba). [AnchorShield](https://dorahacks.io/buidl/46373), second, demonstrated [wallet-bound eligibility](https://github.com/Ridwannurudeen/anchorshield/tree/93354cf27fb1b0f128610cb07546ec5b5ff9ac34). | Make the boundary testable. Verify the correct share and recipient and show that an old credential stops working after replacement. State exactly what the prover and the ledger see. |

## Evidence plan by judging weight

The [public brief](https://www.hackathonradar.com/database/hackathon/stellar-hacks-full-orbit-2026) gives the following weights and breaks ties on working product.

1. **Working product, 30.** Give the judge one clean run path and fallback public receipts. Verify the judged revision on an independent machine. Do not make the judge depend on a funded personal wallet.
2. **Innovation, 25.** Explicitly acknowledge Lattice Will and Lifeboat. Lead with the combination of a sealed split, independent card checks, revocation before payout, and off-site recovery.
3. **Market fit, 25.** Record [unaided trials](VALIDATION.md), errors and actual wallet-team objections. No synthetic completion should appear in a customer metric.
4. **Code quality, 20.** Include the one-stroop regression, alternate claim order, partial failure recovery and session expiry. Distinguish a generated external signer from a live Varial extension. Link [wallet limitations](WALLET.md) and [recovery instructions](RECOVERY.md).

Do not claim first-in-category status, guaranteed prize placement, complete identity privacy, key recovery by guardians, legal inheritance, or permanent access after a Testnet reset.
