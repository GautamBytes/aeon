# Collect a Testnet share without the website

For protected cards, see [the unlock and key file guide](PROTECTION.md) before starting.

## Browser recovery kit

1. Save the trusted `recover.html` in advance. From this checkout, use Node 24, `pnpm install --frozen-lockfile` and `pnpm portable`. The output lives in `apps/web/public/portable/`. Check its SHA-256 against the build output. Use only synthetic Testnet credentials.
2. Open the file directly. Load a single unclaimed JSON card or an image of its QR. Use a temporary recipient or enter an existing funded Stellar Testnet G address. You never need a recovery phrase.
3. **Verify offline** checks the proof against the commitment in the card and verifies the local signature. This alone cannot tell you whether the vault exists or the share was spent.
4. **Check on Stellar** verifies the registry and current plan, reads the timer and spent flag, and simulates the claim when eligible. The browser sends the recipient, share, proof and recipient-bound signature to the Testnet RPC. It keeps the seed and private path local. A signed claim can be relayed to the chosen destination. A temporary address needs Friendbot funding. Wait for expiry and refresh if necessary.
5. Confirm the exact recipient and amount before choosing Claim. An ephemeral signer covers the transaction fee using free test XLM. Save the public receipt. Temporary account keys are discarded when the tab closes. If confirmation is delayed, check the transaction by hash. Avoid creating another payment until you know the outcome.

The original server and owner can be offline. Settlement still requires network access, available Stellar Testnet contracts, a funded destination and working fee funding. Archived contracts may need restoration. A Testnet reset can erase the state. A copied plain card can be used by someone else. Protect card files and delete unneeded test copies.

## Command line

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
