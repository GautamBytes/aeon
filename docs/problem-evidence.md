# AEON | What is supported before interviews?

**20 December 2026 · Secondary evidence only.** There are no AEON interview results, testimonials or partner commitments here. The current project records confirm automated Testnet transfers. That establishes technical feasibility for those runs. It cannot establish that an heir can use the product without coaching.

## Evidence and competing explanations

| Source | What it supports | What to challenge in the pilot |
|---|---|---|
| [Eleshin et al., CHI 2025, section 5.4](https://www.sauvikdas.com/uploads/paper/pdf/63/pdf.pdf#page=11) · [DOI](https://doi.org/10.1145/3706598.3713209) | The study combined 20 interviews with a survey of 643 people. Of 279 respondents who recognized a seed phrase correctly, 22% reported sharing it with family for access after death or serious injury. Some interviewees saw little urgency or felt they held too little to plan. | Do not infer that 78% lacked an inheritance plan. They could have other arrangements. Before showing AEON, ask what happened during the last recovery attempt and why they might keep their existing arrangement. |
| [Tang et al., CHI 2026](https://hcirxiv.org/2026.chi.1333/) | Interviews with 21 older adults in the US found reliance on familiar paper-based practices for digital accounts. Trust in people and existing routines shaped choices. | This is broader than cryptocurrency. Test whether a printed card helps someone act independently and whether they realize a copy is sensitive. |
| [Household Bitcoin discussion, 2023](https://www.reddit.com/r/Bitcoin/comments/15ieflo/) | Participants described instructions, trusted help and family rehearsals. Some thought existing routines were enough. | The alternative is a rehearsed household plan. Ask the holder what benefit an extra app and timer would add. |
| [Crypto access after a death, 2023](https://www.reddit.com/r/CryptoCurrency/comments/17p25ac/) | One family account illustrates uncertainty over where assets are held and which recovery process applies. | A scan test silently assumes the heir can find the card and knows which app it belongs to. Record that as a limitation. A future discovery test should start without a direct app link. |
| [Discussion of simple transfer methods, 2021](https://www.reddit.com/r/CryptoCurrency/comments/od7dxp/) | Some commenters worried about trusting intermediaries or asking inexperienced relatives to make transactions. Others preferred simpler off-chain arrangements. | Ask for the first action the heir would take alone. Observe whether wallet onboarding or recognizing the receipt is harder than operating the card. |

The community discussions are self-selected examples. They do not provide rates or evidence of purchasing intent. The research is not specific to Stellar households in India. No author or commenter was contacted.

## Two wallet desk reviews, zero developer interviews

**Varial.** [Stellar's announcement](https://stellar.org/blog/foundation-news/freighter-is-now-varial) describes the wallet transition. [Stellar's signing guide](https://developers.stellar.org/docs/build/guides/freighter/sign-soroban-xdrs) and the [AEON adapter](../apps/web/src/lib/wallet.ts) make a technical review possible. AEON checks the network and account. Ask a maintainer to assess the approval screen, what happens after rejection, who funds an heir with no account, and who owns support if storage expires. An app discovery listing is unconfirmed.

**LOBSTR.** [LOBSTR Vault](https://vault.lobstr.co/) uses a multisignature approval model. AEON instead gives a guardian limited delay authority. Ask whether users would prefer an additional approval to an automatic eligibility window, and which operations the wallet could support. Verify a compatible Testnet signing path before proposing a distribution trial. No integration agreement or developer endorsement exists.

## Findings from the existing product walkthrough

1. The primary journey starts with preset shares. A correct 60/40 result alone is weak evidence of understanding. The protocol asks for fictional labels different from the defaults and checks the actual file handed over.
2. The downloaded household backup and the individual file serve different purposes. Handing over the whole backup is a critical failure, even if the heir can claim.
3. A disposable wallet removes the need to obtain an account independently. Keep “can use this demo” separate from “can onboard into a production wallet.”
4. The owner can still check in after the timer expires until the first payout. A missed check-in cannot establish death. Verify this in the debrief.
5. Local browser profiles can accidentally share a session. The facilitator must separate the owner and heir. The existing [ledger evidence](RESULTS.md) verifies synthetic payouts only.

## Honest submission wording today

“AEON demonstrates separate Testnet payouts and a recovery path outside the website. Prior studies describe problems with digital handoff and show why familiar paper credentials deserve testing. Our next question is whether a relative can collect the right share without assistance while understanding the risk of a copied card.”

Replace the last sentence only after reviewing consented first attempts. No public outreach or publication has been authorized.
