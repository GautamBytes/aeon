# Vault payout and timing checks

20 December 2026 · Scope 26 · Local Soroban test host

**All 60 workspace tests passed.** Four added checks run against each vault version. One records an important policy edge case. A passing test for that case means the behavior is reproducible, not that the policy is desirable.

## What owners and heirs should know

The first successful claim fixes a balance for calculating each share. Earlier claims round down to whole stroops. The final heir receives **everything still in the vault**. In an ordinary distribution this accounts for rounding. Direct token transfers after the first payout can make the difference much larger.

In the [late-transfer test](../contracts/aeon-vault/src/test.rs#L840), the estate starts with 10,000 stroops and a 60/25/15 split. The first heir receives 6,000. Someone then transfers another 10,000 stroops directly to the contract address using the asset's transfer operation. The second heir receives 2,500. The final heir receives 11,500. Both [V1](../contracts/aeon-vault/src/lib.rs#L661) and [V2](../contracts/aeon-vault-v2/src/lib.rs#L700) distribute that balance this way. The vault's own deposit method rejects top-ups after the first claim.

For the demo, direct users to the app's deposit flow and warn against direct transfers after an estate opens. Label the last payout as the remaining balance. Before production, define who should receive late funds and how to handle transfers after every share has been claimed. The test records current behavior so a future change must make that choice explicit.

## Standard distributions

The [order matrix](../contracts/aeon-vault/src/test.rs#L693) tested all six claim orders for the same three-heir fixture on both versions. Each input used a fresh estate. The table gives each share rounded down before the final claimant receives any remainder.

| Opening stroops | 60% | 25% | 15% | Remainder |
|---:|---:|---:|---:|---:|
| 10,000 | 6,000 | 2,500 | 1,500 | 0 |
| 10,001 | 6,000 | 2,500 | 1,500 | 1 |
| 10,003 | 6,001 | 2,500 | 1,500 | 2 |
| 10,019 | 6,011 | 2,504 | 1,502 | 2 |
| 100,000,007 | 60,000,004 | 25,000,001 | 15,000,001 | 1 |
| 1,000,000,000 | 600,000,000 | 250,000,000 | 150,000,000 | 0 |

The matrix completed 72 distributions and checked 216 recipient credits. Each payment matched the expected amount. The sum of recipient credits and remaining vault balance equaled the opening balance after every payment. All 72 estates closed at 100% claimed and zero remaining.

## Timing and top-ups

- [Minimum balance](../contracts/aeon-vault/src/test.rs#L623). At 1 and 9,999 stroops the first claim failed without consuming the card. After a top-up to 10,000 the same 60% claim paid 6,000.
- [Interval change](../contracts/aeon-vault/src/test.rs#L751). At second 59 of a 60-second interval, setting the period to 20 seconds started a fresh 20-second clock. Adding one stroop a second before expiry did not reset it. A claim failed one second early and paid exactly at the deadline.
- [Guardian timing](../contracts/aeon-vault/src/test.rs#L790). V1 paid at 60 seconds. V2 paid at 85 seconds when the owner added 10 seconds of grace and a guardian added a 15-second hold. Both rejected the claim one second early. The [V2 guardian test](../contracts/aeon-vault-v2/src/lib.rs#L744) also covers repeat holds and revocation.

## Reproduce

Use the [README prerequisites](../README.md). Build the WASM fixtures first. The offline test commands assume the crates are cached.

```sh
pnpm contracts:build
cargo test --offline -p aeon-vault -p aeon-vault-v2 financial_check
cargo test --offline --workspace
```

The full run includes 21 V1, 22 V2, 3 registry, 7 verifier and 7 protocol fixture tests. The matrix uses one fixed split and three existing credentials. It does not cover every possible allocation. Asset transfers and claim methods ran locally with simulated ledger time and mocked account authorization. No public transactions, contract deployments, real assets or wallet signatures were needed. This is a functional check, not a security audit.
