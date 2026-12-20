# Wallet integration kit

## Two Testnet paths

Use a funded Stellar Testnet account in Varial to retain control when a server restarts. Connect on the home page before opening a vault. Confirm the source, network, contract, operation and fee in your wallet. Save the public vault ID and private card backup separately. Reconnect to the same account and choose **My vault → Find a vault by public ID** to reopen on another device. The previous public ID is a convenience, not an ownership proof. A different account cannot act as the owner.

Alternatively, skip the extension to use the local disposable wallet. Each isolated browser profile gets one funded account. Server restart, two hours of elapsed session lifetime or cookie loss ends signing access. Never use this for real assets.

## Integration contract

The [client adapter](../apps/web/src/lib/wallet.ts) selects the active wallet. The [route](../apps/web/src/app/api/estate/route.ts) accepts same-origin localhost JSON only. It prepares an unsigned transaction for an external G-address. The browser checks Testnet, account, operation count and transaction identity. The relay accepts signed envelopes for pending preparations for two minutes. The owner approves every external mutation. The adapter now uses @stellar/varial-sdk 7.0.0. [Varial was previously named Freighter](https://stellar.org/blog/foundation-news/freighter-is-now-varial). The existing storage key is retained for continuity. [Varial verification](devices/VARIAL.md) covers the extension owner path, including cancellation, signing and reconnecting. The fee warning and second-device limit are documented there.

Example using a funded Testnet wallet in the local Next.js client:

```ts
import { connectVarial, request } from '@/lib/wallet';
const owner = await connectVarial();
const { vault } = await request<{vault:string}>('create', {seconds: 300});
const status = await request<{owner:string}>('status', {vault});
if (status.owner !== owner) throw Error('Different owner');
```

| Intent | Request fields | Evidence |
|---|---|---|
| Fund | deposit with vault and amount as a decimal string | Transaction hash and refreshed balance |
| Seal or rotate | seal with vault, root, previousRoot and shares in basis points | New ledger commitment. Replace every private card |
| Renew | heartbeat with vault | Updated lastHeartbeat and heartbeatNonce |
| Assign a guardian | guardian with vault and guardian address or null | Refreshed guardian field |
| Delay | emergency with vault and seconds, signed by the guardian | Confirm holdSecs. The owner can revoke it |
| Rehearse | rehearse with a prepared claim after unlock | Simulated payout, no transaction |
| Pay | claim with the same recipient-bound proof and signature | Confirm the recipient credit independently |

If confirmation times out, reconcile the vault and transaction hash before repeating a deposit. A read-only status call does not require a funded session. The protocol does not identify death, mail reminders or guarantee long-term availability. Importing a calendar reminder is optional and must be repeated after a check-in.

## Pilot acceptance

Start with one wallet engineer and two consenting pairs using synthetic data. Ask the engineer to review external signing and session termination. Use [the study brief](VALIDATION.md) to measure successful recovery, assistance and understanding of copies. The aggregate result must include abandoned attempts. These are targets, not observed adoption.
