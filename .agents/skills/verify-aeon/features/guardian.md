# Guardian
## Sub-features
Appointment, hold, revocation, storage renewal and credential replacement.
## How to get to it (user POV)
Open Guardian in a second profile and get its public address. Assign it through Timing and emergency guardian in the first profile.
## Driving it with Playwright
Use scripts/guardian.mjs --live only with Testnet permission. Inspect the vault, apply a hold, refresh the owner dashboard, revoke the guardian, renew storage and replace cards. The old card must fail. The CLI must collect the predicted share.
## Gotchas
After a first payment there can be no emergency hold. Confirm the deployment is current. CLI payment is public.
