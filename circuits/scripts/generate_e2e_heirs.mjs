import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { buildPoseidon } from 'circomlibjs';
import * as snarkjs from 'snarkjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS_DIR = path.resolve(__dirname, '../artifacts');
const LEVELS = 4;
const NULLIFIER_DOMAIN_TAG = 11404356n;

function toBe32Hex(decStr) {
  return BigInt(decStr).toString(16).padStart(64, '0');
}

function encodeG1(g1) {
  return toBe32Hex(g1[0]) + toBe32Hex(g1[1]);
}

function encodeG2(g2) {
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
  return { hi, lo };
}

async function main() {
  const poseidon = await buildPoseidon();
  const F = poseidon.F;
  const hash = (inputs) => BigInt(F.toObject(poseidon(inputs)));

  // Deterministic 32-byte FIPS 204 seeds (matching Rust SigningKey::<MlDsa65>::from_seed)
  const specs = [
    { label: 'Alice (60%)', seedByte: 0x11, shareBps: 6000n, claimSalt: 11111111111111111111111111111n },
    { label: 'Bob (25%)',   seedByte: 0x22, shareBps: 2500n, claimSalt: 22222222222222222222222222222n },
    { label: 'Carol (15%)', seedByte: 0x33, shareBps: 1500n, claimSalt: 33333333333333333333333333333n },
  ];

  const leaves = Array(1 << LEVELS).fill(0n);
  const heirs = specs.map((s, idx) => {
    const seed = new Uint8Array(32).fill(s.seedByte);
    const { publicKey } = ml_dsa65.keygen(seed);
    if (publicKey.length !== 1952) {
      throw new Error(`Unexpected ML-DSA-65 pk length: ${publicKey.length}`);
    }
    const { hi, lo } = sha256ToLimbs(publicKey);
    const leaf = hash([hi, lo, s.shareBps, s.claimSalt]);
    const nullifier = hash([hi, lo, s.claimSalt, NULLIFIER_DOMAIN_TAG]);
    leaves[idx] = leaf;
    return { ...s, idx, seedHex: Buffer.from(seed).toString('hex'), pkHex: Buffer.from(publicKey).toString('hex'), hi, lo, leaf, nullifier };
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

  function getPath(leafIdx) {
    const pathElements = [];
    const pathIndices = [];
    let idx = leafIdx;
    for (let lvl = 0; lvl < LEVELS; lvl++) {
      const isRight = idx & 1;
      pathElements.push(layers[lvl][isRight ? idx - 1 : idx + 1].toString());
      pathIndices.push(isRight);
      idx >>= 1;
    }
    return { pathElements, pathIndices };
  }

  const vk = JSON.parse(readFileSync(path.join(ARTIFACTS_DIR, 'verification_key.json'), 'utf8'));
  const heirVectors = [];

  for (const h of heirs) {
    const { pathElements, pathIndices } = getPath(h.idx);
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(
      {
        pkHashHi: h.hi.toString(),
        pkHashLo: h.lo.toString(),
        shareBps: h.shareBps.toString(),
        claimSalt: h.claimSalt.toString(),
        pathElements,
        pathIndices,
      },
      path.join(ARTIFACTS_DIR, 'aeon_heir.wasm'),
      path.join(ARTIFACTS_DIR, 'aeon_heir_final.zkey'),
    );
    const ok = await snarkjs.groth16.verify(vk, publicSignals, proof);
    if (!ok) throw new Error(`snarkjs verify failed for ${h.label}`);

    heirVectors.push({
      label: h.label,
      seedByte: h.seedByte,
      pkHex: h.pkHex,
      shareBps: Number(h.shareBps),
      nullifierHex: toBe32Hex(publicSignals[1]),
      proof: {
        a: encodeG1(proof.pi_a),
        b: encodeG2(proof.pi_b),
        c: encodeG1(proof.pi_c),
      },
    });
  }

  const out = {
    merkleRootHex: toBe32Hex(merkleRoot.toString()),
    vk: {
      alpha_g1: encodeG1(vk.vk_alpha_1),
      beta_g2: encodeG2(vk.vk_beta_2),
      gamma_g2: encodeG2(vk.vk_gamma_2),
      delta_g2: encodeG2(vk.vk_delta_2),
      ic: vk.IC.map(encodeG1),
    },
    heirs: heirVectors,
  };

  const outPath = path.join(ARTIFACTS_DIR, 'e2e_3heirs_vector.json');
  writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(`✅ Exported 3-heir real ML-DSA-65 + Groth16 E2E vectors to ${outPath}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
