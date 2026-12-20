# AEON | Who would use it, who would pay, and what already exists?

**Research snapshot · 20 December 2026**
For Stellar Hacks Full Orbit. Public sources and the existing Testnet record only. Prices are published list prices in their original currencies. Product pages describe their own offerings. Repository descriptions establish prior work, not independent evidence of a working deployment, customers, or participation in this event.

## The decision

Start with **a Stellar wallet holder planning for two relatives who do not have Stellar accounts today**. Ask whether the owner can give each relative a private, limited claim without sharing the owner's recovery phrase. The product fails that family if the heir cannot recover independently, or if the family cannot keep a copyable card safe.

The first potential buyer is a wallet product lead deciding whether to include a recovery option. The owner chooses and maintains the plan. The heir needs clear instructions, a usable destination and a way to verify the amount. These are three different decisions. A developer's willingness to test an integration does not establish family demand.

## Where AEON overlaps existing products

| Alternative | What the source supports | Price evidence | Decision for AEON |
|---|---|---|---|
| [InheritVault on Stellar](https://github.com/ishtiaqahmedcoder/InheritVault) | The repository describes check-ins, a grace period, multiple beneficiaries and percentage splits. Its README describes the web client as a static mockup. | No commercial price verified | The closest functional comparison. Show the live separate-browser payouts and a claim from a replacement credential. Timed splits alone are already prior work. |
| [TTL-Legacy on Stellar](https://github.com/TTL-Legacy/TTL-Legacy) | Describes passkey check-ins and a time-triggered beneficiary vault. The project also describes privacy via a beneficiary commitment. Its own roadmap places multi-heir splits in a later version. | No commercial price verified | Do not claim that passkeys, timeouts or hiding a beneficiary are individually new. Demonstrate exactly what becomes public at payout. |
| [0xWills](https://0xwills.com/) | Safe-based Testnet beta with named wallet addresses, split percentages, check-ins, trusted confirmations and a fallback. | Advertised free Testnet beta | A household that wants independent witnesses might prefer this model. AEON's guardian can delay opening, but cannot certify death. AEON can issue a card before its holder chooses a recipient wallet. |
| [Casa](https://casa.io/pricing) | Bundled custody and inheritance. Its [21 May 2026 support note](https://support.casa.io/knowledge/comparing-inheritance-solutions) describes multiple inheritance arrangements across membership tiers. | Standard lists USD 250 billed annually. Premium lists USD 2,100 annually. | A viable alternative for households buying onboarding and support across supported assets. These are bundled prices, not evidence that an XLM holder would pay that much for inheritance. |
| [Inheriti](https://inheriti.com/solutions/digital-inheritances/) | An appointed person initiates access to secret data. The owner's inactivity matters to approval. It can cover passwords and other information beyond tokens. | [EUR 39.99 setup](https://inheriti.com/pricing/) for inheritance, with optional extra charges | Prefer this category if the need is handing down documents or credentials. AEON demonstrates a transfer of a share of deposited test XLM, not general estate administration. |
| [LOBSTR Vault](https://vault.lobstr.co/) | Adds signature requirements to a Stellar account. Signers approve transactions on their devices. | No separate inheritance price verified | Multisignature is a substitute when trusted co-signers can coordinate. Test whether independent collection after a waiting period matters more than requiring another approval. |
| Existing wallet backup or written instructions | A family may already know how to recover the account. [SDF's wallet guide](https://stellar.org/learn/wallets-to-store-send-and-receive-lumens) explains the responsibility that accompanies self-custody. | No separate AEON fee | Ask for the last successful recovery rehearsal. If the existing method already works, the case for another app or reminder is weak. |

**Defensible demonstration.** In [AEON's recorded trials](RESULTS.md), two different recipients collected 6 and 4 test XLM. In a separate trial an owner revoked a hold, rotated the plan, invalidated the earlier credential and a command-line user collected 5,501 stroops. The household can rehearse before payment. These results demonstrate a working combination. They do not establish exclusivity, production security, adoption or automatic legal inheritance.

The tradeoff belongs in the pitch. A copied card can enable a claim. A missed check-in may be unrelated to death. The allocation is committed before claims, but the recipient and share are visible at collection. The [standalone path](RECOVERY.md) still requires a compatible checkout, the circuit files, a funded Testnet recipient and a functioning network. Include an unaided recovery test before claiming that a nontechnical family can manage these steps.

## Two distribution candidates

| Candidate | Public evidence and scope | Next test before treating it as a channel |
|---|---|---|
| Varial, formerly Freighter | [SDF's rebrand announcement](https://stellar.org/blog/foundation-news/freighter-is-now-varial) describes app discovery. The [Chrome Web Store listing](https://chromewebstore.google.com/detail/varial-wallet/bcacfldlkkdogcmkkibnjlakofdplcbk?hl=en-US) showed 20,000 users and an update dated 19 November 2026. | Test a real extension on two devices with the same funded Testnet account. Confirm approval prompts, cancellation and recovery. A listing in Discover requires a separate decision from the wallet. |
| LOBSTR | The [extension listing](https://chromewebstore.google.com/detail/lobstr-wallet-stellar-xrp/ldiagbjmlmjiieclmdkagofdjcgodjle) showed 7,000 users. It connects to a mobile wallet for approvals. [Google Play](https://play.google.com/store/apps/details?hl=en&id=com.lobstr.client) showed 1M+ downloads for its multi-network mobile app. | Establish support for the exact Testnet network, Soroban transaction and signing flow before committing to a pilot. Mobile downloads are cumulative and include other networks. They do not measure active Stellar households. |

The visible extension counts are rounded snapshots. The audiences may overlap. Do not add them to each other or to mobile downloads. No listing, promotion, wallet integration agreement, paid account or partner commitment was confirmed. Whether the two organizations would procure an external integration is unknown.

## A bottom-up estimate with explicit assumptions

**Verified demand floor: zero paid integrations demonstrated.** Two public products qualify for a technical discussion. This is a deliberately short prospect list, not an estimate of the whole wallet market. A pilot with one willing team would cover one buyer, even if many households tried its feature.

Use the 20,000-user Varial listing only for sensitivity analysis. Each scenario assumes a wallet permits recruitment during a 90-day Testnet pilot. Each qualified start is one owner with a willing heir and a compatible account. The outcome is a completed rehearsal by a pair. Count owners and heirs together once. No conversion rate below was measured.

| Illustrative scenario | Share reached | Invitations seen | Eligible starts per exposure | Pairs starting | Unaided completion | Completed pairs |
|---|---:|---:|---:|---:|---:|---:|
| No placement | 0% | 0 | — | 0 | — | 0 |
| Small opt-in test | 1% | 200 | 2% | 4 | 50% | 2 |
| Broader invitation | 5% | 1,000 | 3% | 30 | 60% | 18 |
| Strong placement | 10% | 2,000 | 5% | 100 | 70% | 70 |

Example: 20,000 × 5% × 3% × 60% = 18 completed pairs. Cutting the qualified-start rate to 1% reduces that figure to six. If support can handle only ten pairs, cap invitations accordingly and report the actual cohort. This is a planning tool, not a forecast. Even a successful Testnet rehearsal demonstrates usability, not willingness to entrust real assets.

For a commercial estimate, multiply the **number of contracted wallets** by an independently validated annual support price. At an illustrative USD 3,000 per wallet per year, zero, one and two buyers mean USD 0, USD 3,000 and USD 6,000 in annual support billings respectively, before integration, infrastructure and support costs. USD 3,000 is a sensitivity input only. It is not a published competitor price, customer quote, or signed agreement. Do not multiply household rehearsals by a wallet contract price. Avoid extrapolating a global market value from token market capitalization, network volume or inaccessible-wallet figures.

## What would change the recommendation?

1. Run the [five owner interviews and two owner/heir trials](VALIDATION.md) before asking for wider distribution. Record whether a paper holder can actually get from a card to a usable recipient account. Include assisted attempts and failures.
2. Ask the wallet team's product lead for a concrete pilot decision and its support owner. Ask the engineer to review the signing flow and estimate the work to support an expired session or unavailable service. A reply alone does not validate pricing.
3. If owners prefer shared approval over automatic eligibility, revisit the guardian model. If heirs need help obtaining a destination, prioritize wallet onboarding over additional financial features. If a buyer cannot identify a budget, keep the project a Testnet research tool and revise the revenue assumptions.
