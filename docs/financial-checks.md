# Vault payout and timing checks

Scope 36 · Local Soroban test host · V1 and V2

## What owners and heirs should know

The first successful claim fixes the estate balance after the test yield pool returns its funds. Both vaults use the same [payout calculation](../contracts/aeon-vault/src/settlement.rs). Each payment reduces the unpaid portion of that snapshot. Earlier payments round down to whole stroops. The last heir receives the unpaid snapshot including the rounding remainder.

In the [late-transfer test](../contracts/aeon-vault/src/test.rs#L840), the estate starts with 10,000 stroops and a 60/25/15 split. The first heir receives 6,000. Someone then sends another 10,000 stroops directly to the contract address. The second heir receives 2,500 and the final heir receives **1,500**. The previous implementation paid the last heir 11,500. Existing deployments retain that behavior until upgraded.

Use the deposit flow. A direct transfer before the first claim increases the estate. Later direct transfers stay separate. Only after all shares settle can the configured owner authorize `recover_surplus()`, which sends the excess to that owner. It returns zero on an immediate retry. This is neither a refund to the sender nor a way to collect an unclaimed share. If the owner becomes unavailable or a card is never claimed, surplus can remain inaccessible.

## Compatibility

`get_config().remaining_snapshot` starts at zero on new vaults and tracks the unpaid amount after the first claim. Check `estate_unlocked` and `claimed_bps` to distinguish unopened and settled vaults. On upgrade, a missing field decodes as `None`. A vault upgraded before its first claim starts tracking normally at that claim.

Avoid upgrading a legacy vault partway through a distribution. Historical rounding amounts cannot be reconstructed from cumulative percentages alone. When such a vault upgrades, every remaining heir gets their floored share. After settlement the owner can recover any historical rounding along with late transfers. The test removes the field from stored config maps and checks the three subsequent claims or the two remaining claims.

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

## Additional checks

- Each vault version runs 10,000 deterministic accounting cases with 1–16 shares, randomized amounts and direct transfers between claims. They exercise the payout function. The six-order matrix above exercises actual contract calls. Separate boundary tests cover maximum i128 balances and insufficient funds.
- Two valid requests for the same share target different recipients. The host executes them sequentially at the same ledger time. Only the first receives funds. A transfer back to the vault itself fails without spending the card.
- The host renews the vault with one ledger left on the spent-card record. After moving beyond that record’s lifetime, a read restores positive storage lifetime and the second claim still fails. This tests the local host. Network archival, restoration fees and remote RPC availability remain separate concerns.

## Reproduce

Use the [README prerequisites](../README.md). Build the WASM fixtures first. The offline test commands assume the crates are cached.

```sh
pnpm contracts:build
cargo test --offline -p aeon-vault -p aeon-vault-v2
cargo test --offline --workspace
```

Both vault suites passed locally with 25 V1 and 26 V2 tests. Ledger time and account authorization use Soroban test utilities. These checks establish tested behavior only.

## Separate live settlement check

Run `node packages/sdk/scripts/settlement.ts --live` from the project root to create a fresh Testnet vault. It uses disposable accounts, no personal wallet and no existing estate. Each run consumes free Testnet XLM. Use the new verification registry only.

On 20 December, vault `CDJQD3O6OLZRGWEVWEFQ7M7GDKAWBYTITZMIP26JPD7L4GL7W3UIZS36` received 10,001 stroops. Two fee payers submitted the same first claim. Only [one 6,000-stroop credit](https://horizon-testnet.stellar.org/transactions/570156c8754bb507b9da64128783bfda1d634aafb223d3dff5a09b560573be9e/effects) settled. A [late direct transfer](https://horizon-testnet.stellar.org/transactions/87b1ed5568093fca271e1f5dbdfa0a7d9d707c3e464e0e38a54c22457f1c98c7/effects) added 10,000 stroops. Early recovery failed in simulation. Horizon confirmed [4,001 to the final recipient](https://horizon-testnet.stellar.org/transactions/743f1439699451f5a8e1fe0bd66e63cb99400b5905ea3afb718dcbe6b8787d0e/effects) and [10,000 returned to the owner](https://horizon-testnet.stellar.org/transactions/0687fe673e53e677bc808310f6bf1b327178721e8905a23caaf883625729df55/effects). The vault ended at zero.
