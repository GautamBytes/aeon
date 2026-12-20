# AEON | Varial extension verification

20 December 2026 · Tested against AEON a25a190 on localhost:3005 with @stellar/varial-sdk 7.0.0. [Official Varial 5.54.0 release](https://github.com/stellar/freighter/releases/tag/5.54.0), verified against the publisher's SHA-256, loaded in an isolated Chromium profile. Only disposable accounts and free Stellar Testnet assets were used.

## Outcome

- Selected Test Net in the wallet and verified that the selection persisted after reload. The initial Main Net connection was cancelled without approval.
- Before funding, AEON asked for a funded account. Stellar Friendbot supplied 10,000 test XLM. AEON connected to the extension successfully.
- Cancelled one proposed deployment in the wallet. No submission followed. AEON returned to a usable state. The cancelled hash had no Horizon transaction, and the successful deployment used the next sequence number with no gap.
- Signed five requests in the extension. All five returned the same transaction hashes as their unsigned preparations. Horizon confirmed the expected operation, source, destination contract and successful result for each.
- Disconnected in AEON, reloaded and reconnected the same wallet. Reopened the existing vault by public ID. The owner matched, the sealed balance was 10 test XLM and the heartbeat counter was 1. Signed another check-in after reconnecting. The counter reached 2. No heir claimed in this trial.

## Receipts

| Action | Ledger | Charged test XLM |
|---|---:|---:|
| [Create vault](https://horizon-testnet.stellar.org/transactions/ed8f428c5414228d45864aff767d0835c8e466f5470a838dbe1413c302c0b485) | 6349644 | 0.1384042 |
| [Deposit 10 XLM](https://horizon-testnet.stellar.org/transactions/52f264abbba37a61b878775325c34a84d6690ec71d0105d35530ae94be8ee757) | 6349654 | 0.0714359 |
| [Seal 60/40 split](https://horizon-testnet.stellar.org/transactions/1156561f589f000ed820bbdc7edf635601e67e1e3d6b34226d4f34422a1a997c) | 6349664 | 0.0004912 |
| [First check-in](https://horizon-testnet.stellar.org/transactions/38305bbb16a607414a566db9284d574a8a34dc61c428ebdda3c0c104177ad1b0) | 6349671 | 0.0004671 |
| [Check-in after reconnect](https://horizon-testnet.stellar.org/transactions/342afde36b0143fe4c7aa8f9ed651a7d03546e91038a068dc24ef16ad1618303) | 6349685 | 0.0004671 |

The wallet started with 10,000 test XLM. Subtracting 10 for the vault and 0.2112655 in actual ledger fees leaves 9,989.7887345 test XLM. The observed account balance matched exactly. [Public receipt data](varial.json).

## Observed limitation

The extension displayed an insufficient-fee notice and showed the account as unactivated despite the positive Testnet balance visible on Horizon. Its confirmation flow remained available. The cause was not established. Do not treat a wallet warning as safe to ignore. Check the selected network, account, operation and balance before proceeding.

Only the owner path was tested with Varial. The same-browser reconnect did not exercise a second physical device, wallet seed restoration or extension-based beneficiary payout. The earlier cross-process SDK and browser-based beneficiary tests are separate. The temporary wallet was disconnected and its test browser closed. No wallet password, private signing key, recovery words or heir credential is included in this evidence. Do not rely on this disposable vault for future access.
