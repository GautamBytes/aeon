import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildPoseidon } from 'circomlibjs';
import * as snarkjs from 'snarkjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS_DIR = path.resolve(__dirname, '../artifacts');
const LEVELS = 4;
const NULLIFIER_DOMAIN_TAG = 11404356n; // 0xAE0444

function toBe32Hex(decStr) {
  return BigInt(decStr).toString(16).padStart(64, '0');
}

function encodeG1SorobanHex(g1) {
  // Soroban / Ethereum uncompressed G1: be_bytes(X) || be_bytes(Y)
  return toBe32Hex(g1[0]) + toBe32Hex(g1[1]);
}

function encodeG2SorobanHex(g2) {
  // snarkjs G2 format: [[x_c0, x_c1], [y_c0, y_c1], ["1", "0"]]
  // Soroban / Ethereum uncompressed G2: be_bytes(x_c1) || be_bytes(x_c0) || be_bytes(y_c1) || be_bytes(y_c0)
  return (
    toBe32Hex(g2[0][1]) +
    toBe32Hex(g2[0][0]) +
    toBe32Hex(g2[1][1]) +
    toBe32Hex(g2[1][0])
  );
}

function sha256ToLimbs(bytes) {
  const digest = createHash('sha256').update(bytes).digest();
  const hi = BigInt('0x' + digest.subarray(0, 16).toString('hex'));
  const lo = BigInt('0x' + digest.subarray(16, 32).toString('hex'));
  return { hi, lo, digestHex: digest.toString('hex') };
}

async function main() {
  const poseidon = await buildPoseidon();
  const F = poseidon.F;
  const hash = (inputs) => BigInt(F.toObject(poseidon(inputs)));

  // 3 heirs with hidden splits: 60% / 25% / 15% (total = 10000 bps)
  const heirs = [
    { label: 'Heir #1 (60%)', pkBytes: Buffer.alloc(1952, 0x11), shareBps: 6000n, claimSalt: 12345678901234567890123456789n },
    { label: 'Heir #2 (25%)', pkBytes: Buffer.alloc(1952, 0x22), shareBps: 2500n, claimSalt: 98765432109876543210987654321n },
    { label: 'Heir #3 (15%)', pkBytes: Buffer.alloc(1952, 0x33), shareBps: 1500n, claimSalt: 55555555555555555555555555555n },
  ];

  // Build depth-4 Merkle tree (16 leaves, unused slots padded with 0n)
  const leaves = Array(1 << LEVELS).fill(0n);
  const heirData = heirs.map((h, idx) => {
    const { hi, lo, digestHex } = sha256ToLimbs(h.pkBytes);
    const leaf = hash([hi, lo, h.shareBps, h.claimSalt]);
    const nullifier = hash([hi, lo, h.claimSalt, NULLIFIER_DOMAIN_TAG]);
    leaves[idx] = leaf;
    return { ...h, idx, hi, lo, digestHex, leaf, nullifier };
  });

  const layers = [leaves];
  for (let lvl = 0; lvl < LEVELS; lvl++) {
    const prev = layers[lvl];
    const next = [];
    for (let i = 0; i < prev.length; i += 2) {
      next.push(hash([prev[i], prev[i + 1]]));
    }
    layers.push(next);
  }
  const merkleRoot = layers[LEVELS][0];

  function getMerklePath(leafIdx) {
    const pathElements = [];
    const pathIndices = [];
    let idx = leafIdx;
    for (let lvl = 0; lvl < LEVELS; lvl++) {
      const isRight = idx & 1;
      const siblingIdx = isRight ? idx - 1 : idx + 1;
      pathElements.push(layers[lvl][siblingIdx].toString());
      pathIndices.push(isRight);
      idx >>= 1;
    }
    return { pathElements, pathIndices };
  }

  // Generate real BN254 Groth16 proof for Heir #1 (60%)
  const target = heirData[0];
  const { pathElements, pathIndices } = getMerklePath(target.idx);
  const input = {
    pkHashHi: target.hi.toString(),
    pkHashLo: target.lo.toString(),
    shareBps: target.shareBps.toString(),
    claimSalt: target.claimSalt.toString(),
    pathElements,
    pathIndices,
  };

  const t0 = performance.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    path.join(ARTIFACTS_DIR, 'aeon_heir.wasm'),
    path.join(ARTIFACTS_DIR, 'aeon_heir_final.zkey'),
  );
  const proveMs = Math.round(performance.now() - t0);

  const vk = JSON.parse(readFileSync(path.join(ARTIFACTS_DIR, 'verification_key.json'), 'utf8'));
  const verifiedJs = await snarkjs.groth16.verify(vk, publicSignals, proof);
  if (!verifiedJs) {
    throw new Error('snarkjs local verification FAILED!');
  }

  // Check exact public signal order: [merkleRoot, nullifier, pkHashHi, pkHashLo, shareBps]
  if (BigInt(publicSignals[0]) !== merkleRoot) throw new Error('merkleRoot mismatch');
  if (BigInt(publicSignals[1]) !== target.nullifier) throw new Error('nullifier mismatch');
  if (BigInt(publicSignals[2]) !== target.hi) throw new Error('pkHashHi mismatch');
  if (BigInt(publicSignals[3]) !== target.lo) throw new Error('pkHashLo mismatch');
  if (BigInt(publicSignals[4]) !== target.shareBps) throw new Error('shareBps mismatch');

  const sorobanVector = {
    proveMs,
    merkleRootHex: toBe32Hex(publicSignals[0]),
    nullifierHex: toBe32Hex(publicSignals[1]),
    pkHashHiHex: toBe32Hex(publicSignals[2]),
    pkHashLoHex: toBe32Hex(publicSignals[3]),
    shareBps: Number(target.shareBps),
    vk: {
      alpha_g1: encodeG1SorobanHex(vk.vk_alpha_1),
      beta_g2: encodeG2SorobanHex(vk.vk_beta_2),
      gamma_g2: encodeG2SorobanHex(vk.vk_gamma_2),
      delta_g2: encodeG2SorobanHex(vk.vk_delta_2),
      ic: vk.IC.map(encodeG1SorobanHex),
    },
    proof: {
      a: encodeG1SorobanHex(proof.pi_a),
      b: encodeG2SorobanHex(proof.pi_b),
      c: encodeG1SorobanHex(proof.pi_c),
    },
    public_inputs: publicSignals.map(toBe32Hex),
  };

  const outPath = path.join(ARTIFACTS_DIR, 'soroban_test_vector.json');
  writeFileSync(outPath, JSON.stringify(sorobanVector, null, 2));
  console.log(`✅ Groth16 proof generated in ${proveMs}ms, verified in snarkjs, exported to ${outPath}`);
  console.log(`   Public signals (${publicSignals.length}): root=0x${sorobanVector.merkleRootHex.slice(0, 12)}..., nullifier=0x${sorobanVector.nullifierHex.slice(0, 12)}..., shareBps=${sorobanVector.shareBps}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
