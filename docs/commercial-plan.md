# AEON | What a wallet team would buy

20 December 2026 · Local decision memo · Dollar amounts are USD unless indicated. The model is hypothetical.

## Decision

Offer one wallet a **Testnet recovery rehearsal** for two-person households. A wallet should be able to tell whether someone other than its customer can collect an assigned share without the customer's password or the AEON website. Start with a supportable integration, keep the verifier and recovery instructions open, and avoid depending on custody, yield or a percentage of an estate for revenue.

The [market comparison](market-landscape.md) identifies seven alternatives, including existing wallet backups. The [competitive field](stellar-field.md) identifies four relevant projects publicly associated by their authors with Full Orbit. The organizer's private gallery prevents a field-wide comparison. A buyer already satisfied with coordinated multisignature approvals has little reason to switch. Families requiring proof of death, legal execution or a lost-card guarantee should not rely on this prototype.

## The unit of demand

One buyer is a wallet team. One trial is an owner and an heir completing a handoff. A wallet download is neither. No contracted buyers, paid conversions, customer interviews or independently observed household successes have been established.

Use [Varial](https://stellar.org/blog/foundation-news/freighter-is-now-varial) as the first integration candidate because it already has a compatible developer path. LOBSTR is a second discovery candidate. Do not imply either team has agreed. The [90-day scenarios](market-landscape.md) produce 0, 2, 18 or 70 completed pairs from an illustrative one-wallet pilot. The central case needs permission to reach 1,000 people, 30 qualified starts and 18 unassisted completions. These are inputs to challenge. The first experiment is just two pairs.

## Pricing and delivery

1. **Open Testnet kit, free.** Keep the code, verification tools and independent recovery CLI available to developers after release. A wallet can evaluate compatibility before making a purchase.
2. **Pilot, proposed $1,500 once.** Cap at 20 engineering hours for one supported integration, one joint rehearsal and a failure report. At an assumed $50 per delivery hour, $500 remains before direct expenses. If it takes over 30 hours the fee no longer covers labor alone. Obtain a budget owner's actual answer before counting revenue.
3. **Support, proposed $3,000 per wallet per year.** Limit support to four hours per month and one supported wallet version. At $50/hour that costs $2,400 annually. One dedicated $24/month instance leaves $312 annually before overhead. At six hours per month this becomes a $888 loss. The price is fragile. Test whether partners can self-serve or require a higher price. Do not bundle unlimited support.
4. **Households, no fee in the pilot.** [Casa](https://casa.io/pricing) bundles broader services, and [Inheriti](https://inheriti.com/pricing/) sells different recovery features. Neither validates our wallet price. If teams prefer to build internally and cannot identify a budget, stop projecting license revenue.

These are proposed economics, before fixed development, support escalations, sales, security review, compliance, taxes and any external services. No receivables exist. Try different assumptions in the [local calculator](pilot.html).

## Infrastructure and transaction cost

The current local demonstration has no new hosting bill. The static evidence viewer needs no signer. For an isolated, synthetic pilot, [DigitalOcean's Basic plans](https://www.digitalocean.com/pricing/droplets) list $12/month for 2 GiB and 1 vCPU and $24/month for 4 GiB and 2 vCPUs. One isolated 4 GiB environment for three months is $72. A separate worker of the same size doubles this to $144. These are planning references, not a capacity benchmark. Do not deploy the current localhost signer publicly. RPC service, monitoring, backup, availability, independent reviews and incident response need separate quotes.

I read `fee_charged` on each of [15 linked Horizon receipts](receipt-costs.csv). These are observed Testnet charges in lumens, not bills, dollar prices or predictions for mainnet. The trials exclude account funding, opening reserves, initial WASM publication, failed attempts and ongoing operational costs. Stellar describes the [resource and inclusion fee model](https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering).

| Observed action | Test XLM |
|---|---:|
| Create one vault | 0.1365699 |
| Fund it in the first run | 0.0704933 |
| Seal the split | 0.0004912 |
| One check-in | 0.0004671 |
| Two claims together | 0.0265445 |
| **Complete six-transaction handoff** | **0.2345660** |
| Separate nine-transaction guardian and replacement run | 0.6890188 |
| Of which storage renewal | 0.4629500 |

Storage renewal in that trial exceeded both claim fees combined by over 17 times. The second trial ended after one CLI claim. The two trials cannot be compared as if they had the same scope. Twelve check-ins rather than one, with every other charge held fixed, would change the first example to 0.2397041 test XLM. The frequency and size of storage renewals are unknown. Do not annualize the observed renewal without measuring expiry and usage. Use `node scripts/receipt-costs.mjs` to verify the existing samples and refresh the CSV while the receipts are available.

## Distribution and 12-month decisions

| Window | Work and evidence required | Stop or change direction when |
|---|---|---|
| Month 1 | Five owner interviews and two consented owner/heir trials. Time recovery, exclude ledger wait from task time, count assistance, record incorrect amounts and lost-card misconceptions. | Either heir cannot recover independently or an owner cannot explain copying and missed check-ins. Revise before recruiting more people. |
| Months 2–3 | Two wallet engineering reviews. Verify installed Varial Testnet signing, cancellation and recovery from a second device. Ask who owns support, who approves distribution and who controls procurement. | No wallet agrees to an evaluation. Keep the open kit available and stop assuming channel access. |
| Months 4–6 | One limited Testnet integration. Measure actual hours, failed handoffs and support effort. Seek a written scope and budget before offering paid support. | One-off work exceeds the agreed cap or a wallet cannot support heirs without existing accounts. |
| Months 7–9 | Repeat with a second team only after the first works. Run a full lost-service rehearsal. Decide how to treat late funds. Test archive restoration, independent key custody and storage funding. | A recovery still depends on the original operator or the support price does not cover delivery. |
| Months 10–12 | Decide whether to keep this as a developer tool or fund a production readiness review. Require independent security and jurisdiction-specific review before contemplating real assets. | No paid demand, unresolved custody risks or missing maintenance owner. Remain on Testnet. |

Nothing in this plan schedules work or authorizes publication, spending or outreach.
