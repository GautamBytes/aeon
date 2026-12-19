#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CIRCUITS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BUILD_DIR="$CIRCUITS_DIR/build"
ARTIFACTS_DIR="$CIRCUITS_DIR/artifacts"

mkdir -p "$BUILD_DIR" "$ARTIFACTS_DIR"

echo "==> 1. Compiling aeon_heir.circom (BN254)..."
circom "$CIRCUITS_DIR/aeon_heir.circom" \
  --r1cs --wasm --sym \
  -l "$CIRCUITS_DIR/node_modules" \
  -o "$BUILD_DIR"

echo "==> 2. Circuit info:"
npx snarkjs r1cs info "$BUILD_DIR/aeon_heir.r1cs"

PTAU_FINAL="$BUILD_DIR/pot12_final.ptau"
if [ ! -f "$PTAU_FINAL" ]; then
  echo "==> 3. Generating local Powers of Tau (2^12 = 4096 constraints, fast dev/hackathon ceremony)..."
  npx snarkjs powersoftau new bn128 12 "$BUILD_DIR/pot12_0000.ptau" -v >/dev/null
  npx snarkjs powersoftau contribute "$BUILD_DIR/pot12_0000.ptau" "$BUILD_DIR/pot12_0001.ptau" \
    --name="AEON Stellar Full Orbit Phase 1" -e="aeon-protocol30-bell-phase1-entropy-2026" -v >/dev/null
  npx snarkjs powersoftau prepare phase2 "$BUILD_DIR/pot12_0001.ptau" "$PTAU_FINAL" -v >/dev/null
fi

echo "==> 4. Groth16 Phase 2 setup & zkey contribution..."
npx snarkjs groth16 setup "$BUILD_DIR/aeon_heir.r1cs" "$PTAU_FINAL" "$BUILD_DIR/aeon_heir_0000.zkey" >/dev/null
npx snarkjs zkey contribute "$BUILD_DIR/aeon_heir_0000.zkey" "$ARTIFACTS_DIR/aeon_heir_final.zkey" \
  --name="AEON Stellar Full Orbit Phase 2" -e="aeon-protocol30-bell-phase2-entropy-2026" -v >/dev/null

echo "==> 5. Exporting verification key and WASM witness calculator..."
npx snarkjs zkey export verificationkey "$ARTIFACTS_DIR/aeon_heir_final.zkey" "$ARTIFACTS_DIR/verification_key.json" >/dev/null
cp "$BUILD_DIR/aeon_heir_js/aeon_heir.wasm" "$ARTIFACTS_DIR/aeon_heir.wasm"

echo "==> Done! Artifacts in $ARTIFACTS_DIR:"
ls -lh "$ARTIFACTS_DIR"
