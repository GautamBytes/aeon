#!/bin/sh
set -eu
pnpm contracts:build
test -s target/wasm32v1-none/release/aeon_p30_spike.wasm
pnpm contracts:test
pnpm sdk:test
node --test apps/web/src/lib/money.test.ts apps/web/src/lib/storage.test.ts apps/web/src/app/api/estate/amounts.test.mjs
pnpm verify:receipts
pnpm web:build
