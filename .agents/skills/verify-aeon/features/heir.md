# Heir

## Sub-features
Read the QR, check the plan, collect a share

## How to get to it (user POV)
New browser profile → I have a card → Card file

## Driving it with Playwright
--live loads the QR image, verifies the root, waits for the ledger, claims and requires an independent account credit. The same card must then report already claimed.

## Gotchas
One card per image. The local wallet belongs to the browser session. Keep credentials private.

## Camera regression
The compatibility suite generates a synthetic 11.6 MB QR PNG locally. All three engines must decode it and clear the result when an oversized JSON is selected. Keep actual card photos out of fixtures, screenshots and logs. Use Rehearse without paying to verify an unspent share without consuming it.
