/// <reference path="./ambient.d.ts" />
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { p256 } from '@noble/curves/p256';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { buildPoseidon } from 'circomlibjs';
import * as snarkjs from 'snarkjs';

export const AEON_MERKLE_LEVELS = 4;
export const AEON_MAX_HEIRS = 1 << AEON_MERKLE_LEVELS; // 16
export const AEON_NULLIFIER_DOMAIN_TAG = 11404356n; // 0xAE0444
export const ML_DSA_CLAIM_CONTEXT = new TextEncoder().encode('AEON_P30_HEIR_SEAL');

export interface HeirInputSpec {
  label: string;
  shareBps: number;
  seedHex?: string;
  claimSalt?: string;
}

export interface HeirSeal {
  version: 'AEON-SEAL-V1';
  label: string;
  leafIndex: number;
  shareBps: number;
  /** 32-byte FIPS-204 ML-DSA-65 secret seed (keep strictly offline / printed QR only). */
  seedHex: string;
  /** 1,952-byte FIPS-204 ML-DSA-65 public key. */
  pkHex: string;
  /** 248-bit private claim salt (decimal string). */
  claimSalt: string;
  /** 32-byte big-endian hex nullifier. */
  nullifierHex: string;
  /** 32-byte big-endian hex Poseidon Merkle root. */
  merkleRootHex: string;
  /** Depth-4 Merkle sibling path (decimal strings). */
  pathElements: string[];
  /** Depth-4 Merkle left/right indices (0 or 1). */
  pathIndices: number[];
}

export interface CompactQrSeal {
  v: 'AEON-SEAL-V1';
  l: string;
  i: number;
  b: number;
  s: string;
  c: string;
  r: string;
  pe: string[];
  pi: number[];
}

export interface BeneficiaryPlan {
  merkleRootHex: string;
  totalBps: number;
  seals: HeirSeal[];
}

export interface EncodedVk {
  alpha_g1: string;
  beta_g2: string;
  gamma_g2: string;
  delta_g2: string;
  ic: string[];
}

export interface EncodedProof {
  a: string;
  b: string;
  c: string;
}

export interface ProofResult {
  proof: EncodedProof;
  publicSignals: string[];
  publicInputsHex: string[];
  proveMs: number;
}

export interface PasskeyKeypair {
  secretHex: string;
  /** 65-byte uncompressed SEC-1 secp256r1 public key (0x04 || X || Y). */
  publicKeyHex: string;
}

let cachedPoseidon: Awaited<ReturnType<typeof buildPoseidon>> | null = null;

async function getPoseidon() {
  if (!cachedPoseidon) {
    cachedPoseidon = await buildPoseidon();
  }
  return cachedPoseidon;
}

export function toBe32Hex(decStr: string | bigint): string {
  return BigInt(decStr).toString(16).padStart(64, '0');
}

export function encodeG1SorobanHex(g1: [string, string, ...string[]]): string {
  return toBe32Hex(g1[0]) + toBe32Hex(g1[1]);
}

export function encodeG2SorobanHex(
  g2: [[string, string], [string, string], ...unknown[]],
): string {
  // Soroban/Ethereum BN254 G2: x_c1 || x_c0 || y_c1 || y_c0 (all 32-byte BE)
  return (
    toBe32Hex(g2[0][1]) +
    toBe32Hex(g2[0][0]) +
    toBe32Hex(g2[1][1]) +
    toBe32Hex(g2[1][0])
  );
}

export function sha256ToBn254Limbs(bytes: Uint8Array): { hi: bigint; lo: bigint } {
  const digest = createHash('sha256').update(bytes).digest();
  const hi = BigInt('0x' + digest.subarray(0, 16).toString('hex'));
  const lo = BigInt('0x' + digest.subarray(16, 32).toString('hex'));
  return { hi, lo };
}

/**
 * Generates real FIPS-204 ML-DSA-65 Quantum Heir Seals and builds the hidden depth-4
 * Poseidon Beneficiary Merkle Tree. Only `merkleRootHex` is ever published on-chain.
 */
export async function generateBeneficiaryPlan(
  specs: HeirInputSpec[],
  options?: { allowPartial?: boolean },
): Promise<BeneficiaryPlan> {
  if (specs.length > AEON_MAX_HEIRS) throw new Error('Too many heirs');
  const seeds = specs.map(spec => spec.seedHex ?? randomBytes(32).toString('hex'));
  const publicPlan = await generatePublicPlan(specs.map((spec, i) => {
    if (!/^[0-9a-f]{64}$/i.test(seeds[i])) throw new Error('ML-DSA-65 seed must be 32 bytes');
    const { publicKey } = ml_dsa65.keygen(Uint8Array.from(Buffer.from(seeds[i], 'hex')));
    return { ...spec, pkHex: Buffer.from(publicKey).toString('hex') };
  }), options);
  return {
    ...publicPlan,
    seals: publicPlan.seals.map((seal, i) => ({ ...seal, seedHex: seeds[i] })),
  };
}

export type PublicSeal = Omit<HeirSeal, 'seedHex'>;

export async function generatePublicPlan(
  specs: (Omit<HeirInputSpec, 'seedHex'> & { pkHex: string })[],
  options?: { allowPartial?: boolean },
) {
  if (specs.length === 0 || specs.length > AEON_MAX_HEIRS) {
    throw new Error(`Heir count must be 1..=${AEON_MAX_HEIRS}`);
  }
  let totalBps = 0;
  for (const s of specs) {
    if (!Number.isInteger(s.shareBps) || s.shareBps < 1 || s.shareBps > 10_000) {
      throw new Error(`Invalid shareBps for ${s.label}: ${s.shareBps}`);
    }
    totalBps += s.shareBps;
  }
  if (totalBps > 10_000) {
    throw new Error(`Total shareBps (${totalBps}) exceeds 10,000`);
  }
  if (!options?.allowPartial && totalBps !== 10_000) {
    throw new Error(
      `Total shareBps must equal 10,000 (100%) to avoid stranding estate funds (got ${totalBps})`,
    );
  }

  const poseidon = await getPoseidon();
  const F = poseidon.F;
  const hash = (inputs: bigint[]) => BigInt(F.toObject(poseidon(inputs)));

  const leaves = Array<bigint>(AEON_MAX_HEIRS).fill(0n);
  const built = specs.map((spec, idx) => {
    if (!/^[a-f0-9]{3904}$/i.test(spec.pkHex)) throw new Error('Invalid ML-DSA-65 public key');
    const publicKey = Buffer.from(spec.pkHex, 'hex');
    const claimSalt = spec.claimSalt
      ? BigInt(spec.claimSalt)
      : BigInt('0x' + randomBytes(31).toString('hex'));

    const { hi, lo } = sha256ToBn254Limbs(publicKey);
    const leaf = hash([hi, lo, BigInt(spec.shareBps), claimSalt]);
    const nullifier = hash([hi, lo, claimSalt, AEON_NULLIFIER_DOMAIN_TAG]);
    leaves[idx] = leaf;

    return {
      spec,
      idx,
      pkHex: Buffer.from(publicKey).toString('hex'),
      claimSalt: claimSalt.toString(),
      nullifierHex: toBe32Hex(nullifier),
    };
  });

  const layers: bigint[][] = [leaves];
  for (let lvl = 0; lvl < AEON_MERKLE_LEVELS; lvl++) {
    const prev = layers[lvl];
    const next: bigint[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      next.push(hash([prev[i], prev[i + 1]]));
    }
    layers.push(next);
  }
  const merkleRootHex = toBe32Hex(layers[AEON_MERKLE_LEVELS][0]);

  const seals: PublicSeal[] = built.map((item) => {
    const pathElements: string[] = [];
    const pathIndices: number[] = [];
    let cur = item.idx;
    for (let lvl = 0; lvl < AEON_MERKLE_LEVELS; lvl++) {
      const isRight = cur & 1;
      pathElements.push(layers[lvl][isRight ? cur - 1 : cur + 1].toString());
      pathIndices.push(isRight);
      cur >>= 1;
    }
    return {
      version: 'AEON-SEAL-V1',
      label: item.spec.label,
      leafIndex: item.idx,
      shareBps: item.spec.shareBps,
      pkHex: item.pkHex,
      claimSalt: item.claimSalt,
      nullifierHex: item.nullifierHex,
      merkleRootHex,
      pathElements,
      pathIndices,
    };
  });

  return { merkleRootHex, totalBps, seals };
}

/**
 * Serializes a full `HeirSeal` into the compact ~460B QR representation
 * (omitting the 1,952B ML-DSA-65 public key, which is deterministically derived from the 32B seed).
 */
export function compactQrPayloadFromSeal(seal: HeirSeal): CompactQrSeal {
  return {
    v: seal.version,
    l: seal.label,
    i: seal.leafIndex,
    b: seal.shareBps,
    s: seal.seedHex,
    c: seal.claimSalt,
    r: seal.merkleRootHex,
    pe: seal.pathElements,
    pi: seal.pathIndices,
  };
}

/**
 * Accepts either a full `HeirSeal` or a scanned `CompactQrSeal` payload and returns
 * a complete, verified `HeirSeal` by deterministically re-deriving `pkHex` and `nullifierHex`.
 */
export async function expandCompactQrSeal(
  input: HeirSeal | CompactQrSeal,
): Promise<HeirSeal> {
  if ('seedHex' in input && 'pkHex' in input && 'nullifierHex' in input) {
    return input;
  }
  const qr = input as CompactQrSeal;
  if (!qr || qr.v !== 'AEON-SEAL-V1' || typeof qr.s !== 'string' || typeof qr.c !== 'string') {
    throw new Error('Invalid Quantum Heir Seal or Compact QR payload');
  }
  const seed = Uint8Array.from(Buffer.from(qr.s, 'hex'));
  if (seed.length !== 32) {
    throw new Error(`Compact QR seed must be 32 bytes (got ${seed.length})`);
  }
  const { publicKey } = ml_dsa65.keygen(seed);
  const { hi, lo } = sha256ToBn254Limbs(publicKey);
  const poseidon = await getPoseidon();
  const nullifier = BigInt(
    poseidon.F.toObject(poseidon([hi, lo, BigInt(qr.c), AEON_NULLIFIER_DOMAIN_TAG])),
  );

  return {
    version: 'AEON-SEAL-V1',
    label: qr.l,
    leafIndex: qr.i,
    shareBps: qr.b,
    seedHex: qr.s,
    pkHex: Buffer.from(publicKey).toString('hex'),
    claimSalt: qr.c,
    nullifierHex: toBe32Hex(nullifier),
    merkleRootHex: qr.r,
    pathElements: qr.pe,
    pathIndices: qr.pi,
  };
}

/**
 * Signs an on-chain canonical `claim_message` payload using NIST FIPS-204 ML-DSA-65
 * with the exact `AEON_P30_HEIR_SEAL` domain separation context.
 */
export function signClaimWithSeal(
  seal: Pick<HeirSeal, 'seedHex'>,
  claimMessageBytes: Uint8Array,
): Uint8Array {
  const seed = Uint8Array.from(Buffer.from(seal.seedHex, 'hex'));
  const { secretKey } = ml_dsa65.keygen(seed);
  return ml_dsa65.sign(claimMessageBytes, secretKey, {
    context: ML_DSA_CLAIM_CONTEXT,
  });
}

export function verifyClaimSignatureLocal(
  pkHex: string,
  claimMessageBytes: Uint8Array,
  signatureBytes: Uint8Array,
): boolean {
  const pk = Uint8Array.from(Buffer.from(pkHex, 'hex'));
  return ml_dsa65.verify(signatureBytes, claimMessageBytes, pk, {
    context: ML_DSA_CLAIM_CONTEXT,
  });
}

export function loadEncodedVk(artifactsDir: string): EncodedVk {
  const vk = JSON.parse(
    readFileSync(path.join(artifactsDir, 'verification_key.json'), 'utf8'),
  );
  return {
    alpha_g1: encodeG1SorobanHex(vk.vk_alpha_1),
    beta_g2: encodeG2SorobanHex(vk.vk_beta_2),
    gamma_g2: encodeG2SorobanHex(vk.vk_gamma_2),
    delta_g2: encodeG2SorobanHex(vk.vk_delta_2),
    ic: vk.IC.map((pt: [string, string, string]) => encodeG1SorobanHex(pt)),
  };
}

/**
 * Generates a real BN254 Groth16 proof in pure Node.js (zero circom CLI needed)
 * using the precompiled `aeon_heir.wasm` + `aeon_heir_final.zkey`.
 */
export async function proveHeirClaim(
  seal: Pick<PublicSeal, 'pkHex' | 'shareBps' | 'claimSalt' | 'pathElements' | 'pathIndices'>,
  artifactsDir: string,
): Promise<ProofResult> {
  const pkBytes = Uint8Array.from(Buffer.from(seal.pkHex, 'hex'));
  const { hi, lo } = sha256ToBn254Limbs(pkBytes);
  const input = {
    pkHashHi: hi.toString(),
    pkHashLo: lo.toString(),
    shareBps: seal.shareBps.toString(),
    claimSalt: seal.claimSalt,
    pathElements: seal.pathElements,
    pathIndices: seal.pathIndices,
  };

  const t0 = performance.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    path.join(artifactsDir, 'aeon_heir.wasm'),
    path.join(artifactsDir, 'aeon_heir_final.zkey'),
    undefined,
    undefined,
    { singleThread: true },
  );
  const proveMs = Math.round(performance.now() - t0);

  const vk = JSON.parse(
    readFileSync(path.join(artifactsDir, 'verification_key.json'), 'utf8'),
  );
  const ok = await snarkjs.groth16.verify(vk, publicSignals, proof);
  if (!ok) {
    throw new Error('Generated Groth16 proof failed local snarkjs verification');
  }

  return {
    proof: {
      a: encodeG1SorobanHex(proof.pi_a as [string, string, string]),
      b: encodeG2SorobanHex(
        proof.pi_b as [[string, string], [string, string], [string, string]],
      ),
      c: encodeG1SorobanHex(proof.pi_c as [string, string, string]),
    },
    publicSignals,
    publicInputsHex: publicSignals.map((s) => toBe32Hex(s)),
    proveMs,
  };
}

export async function terminateProver(): Promise<void> {
  const g = globalThis as unknown as { curve_bn128?: { terminate?: () => Promise<void> } };
  if (g.curve_bn128?.terminate) {
    await g.curve_bn128.terminate();
  }
}

/**
 * Creates a secp256r1 (P-256) passkey keypair compatible with Soroban's native `secp256r1_verify`.
 */
export function createPasskeyKeypair(seedHex?: string): PasskeyKeypair {
  const priv = seedHex
    ? Uint8Array.from(Buffer.from(seedHex, 'hex'))
    : p256.utils.randomPrivateKey();
  const pubUncompressed = p256.getPublicKey(priv, false); // 65 bytes (0x04 || X || Y)
  return {
    secretHex: Buffer.from(priv).toString('hex'),
    publicKeyHex: Buffer.from(pubUncompressed).toString('hex'),
  };
}

/**
 * Signs a 32-byte `heartbeat_digest` using secp256r1 with low-S normalization for Soroban.
 */
export function signPasskeyDigest(
  secretHex: string,
  digest32: Uint8Array,
): Uint8Array {
  const sig = p256.sign(digest32, Uint8Array.from(Buffer.from(secretHex, 'hex')), {
    lowS: true,
    prehash: false,
  });
  return sig.toCompactRawBytes(); // 64 bytes
}

export function verifyPasskeyDigestLocal(
  publicKeyHex: string,
  digest32: Uint8Array,
  signature64: Uint8Array,
): boolean {
  return p256.verify(
    signature64,
    digest32,
    Uint8Array.from(Buffer.from(publicKeyHex, 'hex')),
    { lowS: true, prehash: false },
  );
}
