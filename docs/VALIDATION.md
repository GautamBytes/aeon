# Would a family be able to use this?

## Study status

No human observations have been collected. See the [step-by-step pilot](PILOT.md) and [secondary evidence](problem-evidence.md). The [field notebook](../apps/web/public/field-kit.html) opens in practice mode. Its Human study mode is for real, consented observations. The former /study timer is now practice only.

## First users

Start with a Stellar wallet user who already holds tokens and wants to designate two people without handing either person a copy of the wallet's recovery phrase. The harder user to serve is the heir. They may have no wallet, limited technical knowledge, and only a piece of paper.

The first distribution hypothesis is an opt-in recovery feature in a Stellar wallet. A partner supplies an account, reminders, transaction previews and signing. AEON supplies a beneficiary commitment, card, wait period, proof and claim. Test a fixed integration and support fee with wallet teams before assuming they will pay. The Testnet build uses disposable accounts to rehearse the experience. No wallet partnership or revenue is claimed.

## Tradeoffs to demonstrate

| Existing approach | What AEON changes | Cost of that choice |
|---|---|---|
| Give a relative a recovery phrase | A card authorizes a defined share after inactivity | A copied card can be used by someone else |
| Require several signers | An heir can act without coordinating other signers | The owner must maintain the check-in schedule |
| Public list of beneficiaries | A commitment conceals the plan before claim | Proof generation and credential handling add complexity |

An owner who misses a check-in can still renew before the first payout. After the first payout, the split is locked. Inactivity cannot establish death. A long absence or hospitalization can trigger access too early. The rehearsal uses seconds so this risk is visible. A real deployment needs independent custody and safety review, a reminder and recovery design, long-term state restoration, and a plan for maintaining public access if the service disappears.

## Field study

These are proposed gates, separate from automated engineering checks. No human results yet. Obtain consent. Use fictional names, free Testnet tokens and a new browser profile. Never collect a seed, card, recording of a QR code, real address book or asset balance.

1. Interview five people who hold digital assets. Ask how they would handle a handoff and what happened the last time they checked it. Do not request identities, backup locations or credentials. Ask for a recent example before showing the prototype. Record approaches that already work.
2. Give two pairs the task of leaving 60% of 10 test XLM to one person and 40% to another. Provide only the app and a separate profile. Do not coach. Time owner setup, count mistakes and check whether each owner explains what happens if a card is copied.
3. Hand the heir only their card and app URL. Ask them to collect their share, identify the recipient and find independent evidence of receipt. Record time waiting on the ledger separately. Count any facilitator help as assisted.
4. Test a missed check-in and ask when the owner loses control. Ask what would make each person decline the product.
5. Ask two wallet maintainers to identify the signing, account onboarding, archive restoration, compliance and support changes needed for a small pilot. A willingness to discuss is not a partnership.

Proposed decision rule: both heirs must collect the expected amount unaided, both owners must identify the bearer risk, and no stale allocation may survive edits. If a person cannot explain the trigger, revise the copy and repeat with fresh participants. If interviews show that backup access already solves the problem, reconsider the target user before investing in distribution.

Use the local [field notebook](../apps/web/public/field-kit.html) to record matched pairs, interviews and engineering feedback. Time each attempt and separate ledger wait from active time. Save the private file after each observation. Do not publish results without consent or quietly replace a failure with a later success. The original CSV is a historical blank template, not an import format for this study.
