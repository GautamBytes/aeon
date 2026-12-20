import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { Address, StrKey } from '@stellar/stellar-sdk/base';
import { Buffer } from 'buffer';
import { poseidon2 } from 'poseidon-lite/poseidon2';
import { poseidon4 } from 'poseidon-lite/poseidon4';
import vk from '../../../circuits/artifacts/verification_key.json';
import { readCard } from '../src/lib/cards';

type Envelope = ReturnType<typeof readCard>;
type G1 = [string, string, string];
type Proof = { pi_a: G1; pi_b: [string[], string[], string[]]; pi_c: G1 };
type Groth16 = {
  fullProve(
    input: Record<string, string | string[] | number[]>,
    wasm: Uint8Array,
    key: Uint8Array,
    logger: undefined,
    witnessOptions: undefined,
    options: { singleThread: true },
  ): Promise<{ proof: Proof; publicSignals: string[] }>;
  verify(key: typeof vk, signals: string[], proof: Proof): Promise<boolean>;
};
const resources = globalThis as typeof globalThis & {
  snarkjs: { groth16: Groth16 };
  __AEON_WASM__: string;
  __AEON_ZKEY__: string;
};

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const decimal = (bytes: Uint8Array) => BigInt('0x' + hex(bytes));
const word = (value: string | bigint) => BigInt(value).toString(16).padStart(64, '0');
const decode = (text: string) => Uint8Array.from(Buffer.from(text, 'base64'));

async function keyHash(key: Uint8Array): Promise<[bigint, bigint]> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(key)));
  return [decimal(bytes.subarray(0, 16)), decimal(bytes.subarray(16))];
}

export async function makePair(vault: string, firstBps: number): Promise<[string, string]> {
  const cards = await makeEnvelopes(vault, [
    { label: 'Alex', shareBps: firstBps },
    { label: 'Sam', shareBps: 10000 - firstBps },
  ]);
  return [JSON.stringify(cards[0]), JSON.stringify(cards[1])];
}

export async function makeEnvelopes(vault: string, heirs: { label: string; shareBps: number }[]) {
  if (
    !StrKey.isValidContract(vault) ||
    heirs.length < 1 ||
    heirs.length > 16 ||
    heirs.some(
      (h) =>
        !h.label.trim() || h.label.length > 80 || !Number.isInteger(h.shareBps) || h.shareBps < 1,
    ) ||
    heirs.reduce((n, h) => n + h.shareBps, 0) !== 10000
  )
    throw Error('Choose a valid vault and 1 to 16 named heirs with positive shares totaling 100%.');
  const cards: Envelope[] = [];
  const leaves = Array<bigint>(16).fill(0n);
  for (const [i, { label, shareBps: b }] of heirs.entries()) {
    const seed = crypto.getRandomValues(new Uint8Array(32));
    const salt = decimal(crypto.getRandomValues(new Uint8Array(31)));
    const { publicKey, secretKey } = ml_dsa65.keygen(seed);
    secretKey.fill(0);
    cards.push({
      v: 'AEON-SEAL-V1',
      vault,
      l: label.trim(),
      i,
      b,
      s: hex(seed),
      c: String(salt),
      pe: [],
      pi: [],
      r: '',
    });
    seed.fill(0);
    leaves[i] = poseidon4([...(await keyHash(publicKey)), BigInt(b), salt]);
  }
  let layer = leaves;
  for (let level = 0; level < 4; level++) {
    for (const card of cards) {
      const at = card.i >> level;
      card.pe.push(String(layer[at ^ 1]));
      card.pi.push(at & 1);
    }
    layer = Array.from({ length: layer.length / 2 }, (_, i) =>
      poseidon2([layer[i * 2], layer[i * 2 + 1]]),
    );
  }
  for (const card of cards) card.r = word(layer[0]);
  return cards;
}

export async function proveCard(text: string, recipient: string) {
  return (await proveDetailed(text, recipient)).claim;
}

export async function proveDetailed(text: string, recipient: string) {
  const card = readCard(text);
  if (!StrKey.isValidEd25519PublicKey(recipient)) throw Error('Choose a valid Stellar recipient.');
  if (BigInt(card.c) >= 1n << 248n) throw Error('Invalid card salt.');
  const { vault, r: root, b: shareBps } = card;
  const seed = decodeHex(card.s);
  const { publicKey, secretKey } = ml_dsa65.keygen(seed);
  seed.fill(0);
  try {
    const [hi, lo] = await keyHash(publicKey);
    const input = {
      pkHashHi: String(hi),
      pkHashLo: String(lo),
      shareBps: String(shareBps),
      claimSalt: card.c,
      pathElements: card.pe,
      pathIndices: card.pi,
    };
    const engine = resources.snarkjs.groth16;
    const started = performance.now();
    const { proof, publicSignals } = await engine.fullProve(
      input,
      decode(resources.__AEON_WASM__),
      decode(resources.__AEON_ZKEY__),
      undefined,
      undefined,
      { singleThread: true },
    );
    const proveMs = Math.round(performance.now() - started);
    const [tree, spentId, high, low, amount] = publicSignals;
    if (
      word(tree) !== root ||
      high !== input.pkHashHi ||
      low !== input.pkHashLo ||
      amount !== input.shareBps ||
      !(await engine.verify(vk, publicSignals, proof))
    )
      throw Error('The private card does not match its sealed plan.');
    const nullifierHex = word(spentId);
    const bps = Buffer.alloc(4);
    bps.writeUInt32BE(shareBps);
    const colon = Buffer.from(':');
    const message = Uint8Array.from(
      Buffer.concat([
        Buffer.from('AEON_CLAIM_V1:'),
        new Address(vault).toScVal().toXDR(),
        colon,
        new Address(recipient).toScVal().toXDR(),
        colon,
        decodeHex(nullifierHex),
        colon,
        bps,
      ]),
    );
    const options = { context: new TextEncoder().encode('AEON_P30_HEIR_SEAL') };
    const signStart = performance.now();
    const signature = ml_dsa65.sign(message, secretKey, options);
    const signMs = Math.round(performance.now() - signStart);
    if (!ml_dsa65.verify(signature, message, publicKey, options))
      throw Error('Local signing failed.');
    const { pi_a: a, pi_b: b, pi_c: c } = proof;
    const claim = {
      vault,
      root,
      shareBps,
      nullifierHex,
      pkHex: hex(publicKey),
      signatureHex: hex(signature),
      proof: {
        a: word(a[0]) + word(a[1]),
        b: word(b[0][1]) + word(b[0][0]) + word(b[1][1]) + word(b[1][0]),
        c: word(c[0]) + word(c[1]),
      },
    };
    return {
      claim,
      proveMs,
      signMs,
      publicSignals,
      publicInputsHex: publicSignals.map(word),
      message,
      signature,
      publicKey,
      options,
    };
  } finally {
    secretKey.fill(0);
  }
}

function decodeHex(value: string) {
  return Uint8Array.from(Buffer.from(value, 'hex'));
}

export async function sampleKeys(card: Envelope) {
  const seed = decodeHex(card.s);
  const { publicKey, secretKey } = ml_dsa65.keygen(seed);
  seed.fill(0);
  secretKey.fill(0);
  const [hi, lo] = await keyHash(publicKey);
  return {
    pkHex: hex(publicKey),
    nullifierHex: word(poseidon4([hi, lo, BigInt(card.c), 11404356n])),
  };
}
