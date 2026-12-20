# Collect a Testnet share without the website

You need the saved JSON **for one heir**, the original AEON project files and an active Stellar Testnet account you control. A printed QR contains this same JSON. Decode it locally. Treat the card as a bearer credential. Never send it to an online decoder or put its contents on a command line. A lab sample or a backup of the entire household is not an individual estate card.

Use a trusted checkout with Node 24 and pnpm 12.29. The CLI reads the SDK, circuit artifacts and deployment record directly. It needs internet access to Stellar Testnet. No Next.js server, owner session, browser extension, wallet secret or contract compiler is required.

## Rehearse without paying

From the root, set RECIPIENT to your own **public** funded Testnet address beginning with G and CARD_FILE to the private JSON path outside the checkout.

```sh
pnpm install --frozen-lockfile
node packages/sdk/scripts/recover.ts --recipient "$RECIPIENT" < "$CARD_FILE"
```

Alternatively use `--card "$CARD_FILE"`. The default run reads the vault, compares the sealed plan, checks whether the card was spent, generates a membership proof and signature locally, and simulates the standalone verifier on Testnet. The RPC sees the proof and public inputs. The seed, label and signature stay local during rehearsal. It does not call Friendbot or broadcast a transaction.

- `waiting` means the plan matched but the inactivity window remains open. Check again after `remainingSeconds`. The owner can still check in before the first payout.
- `ready` means the current plan, timing and verifier checks passed. This is an estimate. The contract decides eligibility at execution.
- `estimatedStroops` uses integer units. Ten million stroops equal one test XLM. The final claimant receives rounding remainders. Confirm the listed recipient, vault and amount independently before submitting.
- A nonzero exit means stop. A superseded or spent card cannot be used. Check the recorded recipient, original card, Testnet availability and current deployment.

## Submit only when intended

```sh
node packages/sdk/scripts/recover.ts --recipient "$RECIPIENT" --card "$CARD_FILE" --submit
```

This sends a recipient-bound signed claim to RPC for simulation and then funds a temporary fee payer through Friendbot and broadcasts to Testnet. The temporary account pays the network fee. The recipient and share become public. A successful run reports the transaction hash and contract payout. Check the recipient's account credit in the transaction effects on Horizon. If confirmation times out, inspect the ledger before trying again.

## Storage health

Compare `instanceLiveUntil` with `ledger` for the vault instance. These are ledger numbers, not wall-clock deadlines. The registry, executable code and persistent records have independent lifetimes. A live instance does not guarantee that every dependency is active. Coordinate maintenance before expiry. If an archived dependency prevents simulation, have a funded Testnet operator inspect the affected storage entries and restore them using Stellar tooling, then repeat the read-only check. This command does not renew storage or pay restoration fees. A network reset can erase the original state permanently. Keep the exact deployment record together with the matching software release.
