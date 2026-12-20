# Public application

Build and serve the site as described in docs/HOSTED.md. Wait for the preview URL to respond. The preview has no signing APIs. Set AEON_SITE to http://localhost:35446/aeon or https://gautambytes.github.io/aeon without a trailing slash. Use an empty AEON_EVIDENCE folder for screenshots.

- Run node scripts/website-test.mjs for direct navigation, responsive layouts, film playback, captions, simulation and sample proof verification. The check rejects requests to application API paths and Friendbot.
- Run node scripts/visual.mjs for courier pointer and keyboard interactions, the letter, planet, hover, motion controls and back navigation.
- Only with disposable Testnet authorization, run node scripts/protected-handoff.mjs --live. It deposits ten test lumens and checks protected exports, backup rehearsal, storage extension on the verification registry, virtual WebAuthn check-in, guardian hold, revocation, navigation, card replacement, separate browser payments and Horizon credits. The optional --skip-hold skips the separate guardian trial. This mode does not drive an installed wallet.
- Closing the tabs discards their signing keys. Never export unmasked codes or private card files. Do not deploy the local service.
