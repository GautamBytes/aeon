# Protected handoff on Stellar Testnet

## Choose what to give each person

| Mode | What the heir needs | What a copied card exposes |
| --- | --- | --- |
| Plain | The original card | A bearer credential that can claim |
| Protected | The encrypted card and its own unlock code | Encrypted data and format metadata |
| Protected with key file | The encrypted card, its own unlock code and its own key file | Encrypted data and format metadata |

Use only disposable accounts and free Testnet XLM. Protecting a file does not change the contract, prove identity, or revoke a previously copied plain card. To retire a leaked credential, replace the plan before the first successful payout.

## Portable demonstration

Run `pnpm portable` after the frozen install. Open `apps/web/public/portable/try.html`. Select **Protect these cards** and optionally **Also require a separate key file**. Choose **Run on Stellar Testnet**. The offline simulation skips credential generation.

1. Save a separate code for each person. Click **Show code 1** for Alex. Copy the complete value, including any hyphens or underscores. The display hides after a minute or when you switch tabs. The code is still available in the original session until you close it.
2. If selected, save that person's key file too. Keep it on a separate device. Send the card, code and key file separately. Never combine them in a message or photo.
3. Save their private card and the standalone recovery file. The quick demo does not create an owner backup. Save both heirs' credentials before closing the page.
4. Open `recover.html` independently. Choose the destination before unlocking. Load the card JSON or a clear photo of one QR. Supply the unlock code and any matching key file. **Unlock card** and **Verify offline** require no network. **Check on Stellar** checks the actual plan, timer and spent status. Review the destination and amount, then confirm the Testnet claim.

## Full owner app

Use the [local setup](../README.md#how-to-run-the-demo). In the allocation step, turn on protection and set a unique owner passphrase of at least 16 characters. Save the backup before sealing. Choose **Rehearse backup recovery**, select that exact file and enter the passphrase again. This only checks the saved file. After reloading, use **Resume vault** and **Restore private backup** to verify the allocation against the active vault and reprint the same protected cards.

The backup is a master credential. It contains the underlying plain cards and their protected exports, encrypted together under the backup passphrase. It does not store the separate unlock codes or key files. Anyone with both the backup and its passphrase can extract all underlying credentials, even when separate key files protect individual exports. Store the backup and passphrase separately. The backup does not restore an expired owner wallet session.

If an heir loses an unlock component, the owner can issue a replacement **only before the first payment**. Replacing the plan changes all cards. Verify the new seal and re-deliver each card, code and optional key file. The app has no code-reset service. After the first payment the split locks. Lost credentials could then prevent collection.

## CLI

Use a private local input stream for the code. Only paths and a public recipient go on the command line. In the example, unlock-code.txt is a temporary test fixture. Do not store it with the card or key file.

```sh
node packages/sdk/scripts/recover.ts --card /private/path/card.json \
  --recipient G... --key-file /separate/path/key.json --code-stdin < /private/input/unlock-code.txt
```

Omit `--key-file` for code-only cards. The command checks the share without submitting by default. Add `--submit` only after reviewing the destination and amount. Existing plain cards continue to use the [original CLI](RECOVERY.md).

## Implementation and trust boundaries

The [protection module](../packages/sdk/src/protection.ts) uses the JOSE library and Web Crypto. The format wraps compact [JSON Web Encryption](https://www.rfc-editor.org/rfc/rfc7516.html) in an AEON-LOCK-1 JSON object. A card uses a fresh 32-byte random direct key, shown as a base64url code. The optional second layer uses an independent random direct key in a separate file. Both use A256GCM. These are two separate secrets, not hardware-backed identity verification. The backup uses PBES2-HS512+A256KW with 600,000 iterations and an independent random salt, then A256GCM. The decoder checks the allowed headers and limits work before decryption.

Unlocking happens locally. The original Next.js proof service still receives the public key and private proof inputs. The portable version builds proofs in-browser. Neither protects against a compromised device or modified application. The paid amount and recipient become public. No independent security audit or long-term availability guarantee has been completed.

## Storage health

The owner dashboard checks the vault, registry, shared reference and both contract code entries. **Check all five entries** shows the actual ledger limits. Times are estimates from recent ledger closes. A short storage lifetime can interrupt access before a long inactivity interval ends. Check again after renewals. Use `pnpm storage:status` for a read-only comparison of the verification deployment and the earlier submission. This runs on demand. No background renewal is configured. Missing or archived data may need separate restoration, and a Testnet reset can remove state.

## Verification records · 20 December 2026

Browser automation used disposable accounts and fictional names. It exercised the actual UI and checked Horizon account credits. These are technical checks, not user research.

- **Owner, browser and CLI.** The owner checked the saved backup with the wrong and correct passphrases, reloaded, restored both encrypted exports and [replaced the plan](https://horizon-testnet.stellar.org/transactions/f344792f5955458a176a1d7336cf92f8bd894b3d93928e3f916b049f6895ddd0). The old card opened locally but failed the current plan check. A browser scanned a rendered QR and [collected 6 XLM](https://horizon-testnet.stellar.org/transactions/9f107bd7a1299180cd2bd8e27660bb9e3ec0b245139a60122000c48203327bea/effects). The CLI quoted and [collected 4 XLM](https://horizon-testnet.stellar.org/transactions/6b635d83c275222ee23c004eb293144c7c5958d6d2c246beca4f056c5784bd58/effects). Both used separate codes and key files.
- **Code-only portable trial.** Swapping the codes failed. The matching credentials paid [6](https://horizon-testnet.stellar.org/transactions/c388a844e6d877f73e594af673465e8bf36a9a5e2b138310fd7cfc124bab2d73/effects) and [4 test XLM](https://horizon-testnet.stellar.org/transactions/26964cf6d01afa0060cd7b942fe495abf0cb3a5cd123c057d589c1d2f1d72755/effects). The previously spent share did not pay again.
- **After shutdown.** With the original browser closed and server stopped, Chrome recovered [5.5 XLM](https://horizon-testnet.stellar.org/transactions/27559f3ea035069c207fe5ba82b0f9e6e08ce6d6e141ba1c1a24fe69ad3b4b14/effects) from an encrypted JSON card, and Firefox recovered [4.5 XLM](https://horizon-testnet.stellar.org/transactions/bb45f4bb323099d4d8092d75845f5c6d4f8ad978a0943e663c24f1249fb876b1/effects) from a generated QR image. A second session refused a spent card. The final vault balance was zero.
- **Storage.** The owner test [renewed its disposable vault](https://horizon-testnet.stellar.org/transactions/7a9e3054ceaff6713e8199a32cbd66df7b14af355ddfb47dbf2fdbde2e7dc718) and [its verification registry](https://horizon-testnet.stellar.org/transactions/28a186be9155afe8416b93c1c6480e6475fd2c61d2f3ab30b4869662b068c6e8). Shared registry code storage also increased. This did not renew the original submission vault.

See [repeatable checks](../.agents/skills/verify-aeon/features/protection.md). No physical print, real household, human usability study or production signing credential was used.
