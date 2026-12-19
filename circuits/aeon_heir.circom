pragma circom 2.1.6;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";

/// AEON Hidden-Beneficiary Merkle Membership + Share + Nullifier Circuit (BN254 Groth16).
///
/// Proves that an heir holding an ML-DSA-65 public key (bound via its full 256-bit SHA-256
/// split into two 128-bit field-safe limbs: pkHashHi, pkHashLo) is included in the vault's
/// hidden Beneficiary Merkle Tree with exact basis-point share `shareBps` (1..=10000), and
/// outputs a deterministic, domain-separated `nullifier` to prevent double-claims.
///
/// Public inputs/outputs (5 signals in exact order verified by Soroban BN254 Groth16 verifier):
///   1. merkleRoot  (output)
///   2. nullifier   (output)
///   3. pkHashHi    (public input: upper 128 bits of SHA-256(ml_dsa_pk))
///   4. pkHashLo    (public input: lower 128 bits of SHA-256(ml_dsa_pk))
///   5. shareBps    (public input: beneficiary share in basis points, 1..=10000)
template AeonHeirClaim(LEVELS) {
    // Public inputs bound directly to Soroban contract state & CAP-87 ML-DSA public key
    signal input pkHashHi;
    signal input pkHashLo;
    signal input shareBps;

    // Private inputs (stored only in the heir's offline Quantum Heir Seal + witness)
    signal input claimSalt;
    signal input pathElements[LEVELS];
    signal input pathIndices[LEVELS];

    // Public outputs
    signal output merkleRoot;
    signal output nullifier;

    // 1. Enforce valid basis points: 1 <= shareBps <= 10000 (14 bits covers up to 16383)
    component gteOne = GreaterEqThan(14);
    gteOne.in[0] <== shareBps;
    gteOne.in[1] <== 1;
    gteOne.out === 1;

    component lteMax = LessEqThan(14);
    lteMax.in[0] <== shareBps;
    lteMax.in[1] <== 10000;
    lteMax.out === 1;

    // 2. Compute beneficiary leaf = Poseidon(pkHashHi, pkHashLo, shareBps, claimSalt)
    component leafHasher = Poseidon(4);
    leafHasher.inputs[0] <== pkHashHi;
    leafHasher.inputs[1] <== pkHashLo;
    leafHasher.inputs[2] <== shareBps;
    leafHasher.inputs[3] <== claimSalt;

    // 3. Compute deterministic nullifier = Poseidon(pkHashHi, pkHashLo, claimSalt, DOMAIN_TAG)
    //    Domain tag 11404356 (0xAE0444) separates nullifiers from leaf commitments.
    component nullifierHasher = Poseidon(4);
    nullifierHasher.inputs[0] <== pkHashHi;
    nullifierHasher.inputs[1] <== pkHashLo;
    nullifierHasher.inputs[2] <== claimSalt;
    nullifierHasher.inputs[3] <== 11404356;
    nullifier <== nullifierHasher.out;

    // 4. Walk depth-LEVELS Poseidon Merkle path up to merkleRoot
    signal cur[LEVELS + 1];
    cur[0] <== leafHasher.out;

    component nodeHashers[LEVELS];
    signal left[LEVELS];
    signal right[LEVELS];

    for (var i = 0; i < LEVELS; i++) {
        // Constrain pathIndices[i] to be strictly binary (0 or 1)
        pathIndices[i] * (1 - pathIndices[i]) === 0;

        // If pathIndices[i] == 0: (cur, sibling), else (sibling, cur)
        left[i] <== cur[i] + pathIndices[i] * (pathElements[i] - cur[i]);
        right[i] <== pathElements[i] + pathIndices[i] * (cur[i] - pathElements[i]);

        nodeHashers[i] = Poseidon(2);
        nodeHashers[i].inputs[0] <== left[i];
        nodeHashers[i].inputs[1] <== right[i];
        cur[i + 1] <== nodeHashers[i].out;
    }

    merkleRoot <== cur[LEVELS];
}

// Depth 4 = supports up to 16 hidden beneficiaries per vault
component main {public [pkHashHi, pkHashLo, shareBps]} = AeonHeirClaim(4);
