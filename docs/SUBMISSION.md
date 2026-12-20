# AEON | Stellar Hacks Full Orbit

## Could your family follow the instructions without you?

Imagine leaving two envelopes in a drawer. One for each of your children. Neither has a wallet yet. How do you know the instructions will work while they can still call you?

I built AEON so a family can rehearse that handoff on Stellar Testnet. An owner sets a waiting period and a split. Each heir gets a private card and can choose a receiving account later. Nobody needs the owner’s recovery phrase.

**[Open AEON](https://gautambytes.github.io/aeon/)** · [See the evidence](https://gautambytes.github.io/aeon/evidence/) · **[Try the quick demo](https://gautambytes.github.io/aeon/try.html)** · [Watch the 2:56 film](https://gautambytes.github.io/aeon/evidence/) · [Pitch deck](https://gautambytes.github.io/aeon/AEON-pitch.pdf)

On the homepage, choose Create a vault to set the timer, protect cards and manage a guardian. Your browser builds proofs and signs Testnet transactions. Keep disposable wallet tabs open. For a quick tour, choose Try Demo and run the offline simulation. For real Testnet transactions, select Protect these cards and run the live example. It creates disposable accounts and uses free test XLM. Keep each unlock code apart from its card.

## We closed the server before either heir claimed

We saved two encrypted cards, separate codes and key files, and the [standalone recovery kit](https://gautambytes.github.io/aeon/recover.html). Then we closed the original browser and stopped the server. Each new browser checked its own card offline before connecting directly to Stellar.

- Chrome recovered [5.5 XLM from a JSON card](https://horizon-testnet.stellar.org/transactions/27559f3ea035069c207fe5ba82b0f9e6e08ce6d6e141ba1c1a24fe69ad3b4b14/effects).
- A fresh session refused the spent card. Firefox recovered [4.5 XLM from a QR image](https://horizon-testnet.stellar.org/transactions/bb45f4bb323099d4d8092d75845f5c6d4f8ad978a0943e663c24f1249fb876b1/effects) to a separately funded address.
- The vault ended at zero. This was a separate trial from the [60/40 handoff in the film](https://gautambytes.github.io/aeon/evidence/#replay).

## How Stellar enforces the split

A Rust Soroban vault stores a commitment to the allocation. A Circom Groth16 proof establishes one share without listing the other heirs. An ML-DSA-65 signature binds that claim to its destination. The contract marks the claim spent as it pays. The receiving address and amount become public at payout. The outer transaction uses a standard Stellar signature.

An owner check-in resets the timer. A guardian can delay opening without redirecting funds. Before the first payment, the owner can replace lost cards. The first payout fixes the distribution balance. In a [separate settlement test](https://github.com/GautamBytes/aeon/blob/main/docs/financial-checks.md), two transactions competed for one share. Only one paid. A late transfer stayed separate until all heirs were paid.

## Reproduce the full owner flow

[Clone the project and follow the setup guide](https://github.com/GautamBytes/aeon#how-to-run-the-demo). With Node 24 and pnpm 12.29.0, run `pnpm install --frozen-lockfile`, then `pnpm web:build`. Start with `pnpm --filter @aeon/web start` and open localhost:3000. Try the [encrypted backup rehearsal and storage checks](https://github.com/GautamBytes/aeon/blob/main/docs/PROTECTION.md). Keep the signing service local.

I built the contracts, circuit, SDK, CLI and browser tools during Full Orbit. The family is fictional and the trials used automated profiles. Plain cards are bearer credentials. The owner backup and its passphrase together expose every share. Live recovery still depends on Testnet availability, funded accounts and maintained storage. Inactivity cannot prove death. AEON is an unaudited prototype and does not create a legal will.
