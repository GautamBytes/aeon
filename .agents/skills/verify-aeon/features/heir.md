# Heir

## Sub-features
Read the QR, check the plan, collect a share

## How to get to it (user POV)
New browser profile → I have a card → Card file

## Driving it with Playwright
--live loads the QR image, verifies the root, waits for the ledger, claims and requires an independent account credit. The same card must then report already claimed.

## Gotchas
One card per image. The local wallet belongs to the browser session. Keep credentials private.
