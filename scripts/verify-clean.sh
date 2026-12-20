#!/bin/sh
set -eu
pnpm contracts:build
test -s target/wasm32v1-none/release/aeon_p30_spike.wasm
pnpm contracts:test
pnpm sdk:test
pnpm web:build
