# AEON | Local engineering review

Follow-up: [Varial verification](devices/VARIAL.md) supersedes the earlier limitation about extension signing below. Second-device verification remains open.

20 December 2026 · Scope 26 · Started at d994d21. The application and financial checks are in 2db0878 and 47a74fc. This review changed no deployed contract, account or public state.

## Release decision

The Testnet demonstration is reproducible on this machine. The receipts back up the historical payouts. A later [Varial trial](devices/VARIAL.md) verified extension signing. Physical paper remains untested. Do not present this as a mainnet custody product or an independent security audit.

| Priority | Finding | Action and remaining risk |
|---|---|---|
| Before real use | The final claimant receives the entire remaining balance, including incoming transfers made directly after the first claim. | Both Rust versions reproduce it. UI and submission notes explain it. Select a late-funds policy and test migration before a real launch. No new code was deployed. |
| Before submission | Several README transaction labels, the fee, ledger, commitment and payout were stale. | Rebuilt the receipt table from the saved deployment. The clean build now checks seven labels and all listed contract addresses. The two-heir trial and separate CLI demo have different amounts. |
| Before submission | A dropped deposit confirmation left the user free to retry without checking the balance. The lab lacked initial-load recovery. | Added a ledger check before deposit, a separate read-only reconciliation button and a retry after a snapshot failure. Tested one missing response in each engine. A temporarily stale ledger is still possible. Never blindly repeat a transaction. |
| Before submission | The interval warning described immediate eligibility. | Both contract versions restart time on an interval change. The dashboard distinguishes that from reducing grace or revoking a hold. |
| Before submission | Original extension dependency deprecated. | Replaced with @stellar/varial-sdk 7.0.0, updated the interface and retained the old storage key. External unsigned preparation passed. The [follow-up](devices/VARIAL.md) verified cancellation, signing and reconnection. |
| Accessibility | Visible text and accessible names differed on two controls. A lab link was distinguished by color alone. | Corrected the names and underlined the link. Nine views in each automated engine returned zero violations for the selected rules. Automated checks cannot prove WCAG conformance. |
| Before public hosting | The localhost signer uses temporary server-held keys. The local prover sees private inputs. | Never expose the interactive service publicly. Use the static [evidence viewer](https://gautambytes.github.io/aeon/) for review. The private backup contains every bearer credential. |

## Checks and limits

- A fresh Git clone, frozen lockfile, local Rust host, TypeScript, production build and live read checks passed on this Mac. The clone had a fresh project folder but shared this machine's compilers and package caches. Hosted CI and a second machine remain untested.
- [Financial checks](financial-checks.md) include 60 Rust tests overall, 72 distributions and 216 credits. Seven SDK tests, four amount checks and two read-only wallet checks passed separately.
- Google Chrome 159, Playwright Firefox 159 and Playwright WebKit 27.2 each exercised home, owner, invalid card, guardian, study and four lab views. Tests generated sample credentials, verified a proof, cleared stale results and retried an interrupted deployment snapshot. The separate interrupted-deposit test uses synthetic API responses. It observed one deposit request followed by a balance read. Its result is not a public payment.
- Native Safari was tested via a separate local tab without enabling WebDriver. Verified navigation, timer choice, beneficiary and guardian screens, study consent gate, live V2 snapshot, lab sample generation, proof result and governance controls. This was a manual smoke pass, not a native Safari accessibility audit.
- The browser suite tested motion preferences, keyboard access and widths 320–1440px. Full screen-reader sessions, physical camera capture, an actual device passkey, native extension interaction and unaided human trials remain open.
- Read-only checks verified the old dashboard state and all [15 action receipts](receipt-costs.csv), including account credits of 6, 4 and 0.0005501 test XLM. The previous recordings show the earlier wallet label. No new Testnet writes were made during this audit.

## Supply chain

| Check | Result | Follow-up |
|---|---|---|
| pnpm audit | 15 findings at baseline, including two critical development findings. Removed unused Vitest and constrained transitive packages to patched releases. One low advisory remains. | [elliptic 6.6.1](https://github.com/advisories/GHSA-848j-6mx2-7j84) is inherited through circomlibjs and ethers. The audit listed no patched release. Recheck upstream before moving beyond test assets. |
| cargo audit | Two advisories and two maintenance warnings in the full lockfile. | [crypto-bigint 0.5.5](https://rustsec.org/advisories/RUSTSEC-2026-0387.html) and [curve25519-dalek 4.1.3](https://rustsec.org/advisories/RUSTSEC-2026-0620.html) arrive through native Soroban tooling. Neither appeared under normal wasm32v1-none target dependencies. Versions required for the advisory fixes are incompatible major lines. Track the host SDK and rerun when updated. The chrono and paste warnings also remain. |
| Local secret screen | No confirmed private credential found in the reviewed Git text history. | detect-secrets with network verification disabled, a positive control, plus Stellar secret and card seed patterns. Entropy flags included public hashes, IDs and test vectors. Binary artifacts were excluded. Screen recordings separately before publishing. |

## Reproduce without broadcasting

Using the README toolchain, run the following from a clean checkout. Use an unused port and a dedicated browser profile. Firefox and WebKit here are Playwright engines.

```sh
pnpm install --frozen-lockfile
pnpm verify
pnpm verify:wallet
pnpm exec playwright install chromium firefox webkit
AEON_CHANNEL=chromium pnpm verify:browser
pnpm --filter @aeon/web start
```

In a second terminal:

```sh
AEON_CHANNEL=chromium AEON_PORT=3000 pnpm verify:compat
AEON_CHANNEL=chromium AEON_PORT=3000 node scripts/visual.mjs
node scripts/receipt-costs.mjs
pnpm audit
cargo audit
cargo tree --target wasm32v1-none -e normal -i crypto-bigint@0.5.5
cargo tree --target wasm32v1-none -e normal -i curve25519-dalek@4.1.3
```

Stop the local server when finished. The audit commands intentionally still report unresolved findings. Receipt refresh rewrites only the local CSV. Public Testnet history can expire. Use the saved evidence if the original state is unavailable, and label it as historical.
