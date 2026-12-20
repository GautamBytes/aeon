import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { Address, StrKey } from '@stellar/stellar-sdk/base';
import { Buffer } from 'buffer';
import QRCode from 'qrcode';
import type { CompactQrSeal, EncodedProof, PublicSeal } from '@aeon/sdk';

export type Card = { label: string; shareBps: number; qr: string; svg: string };
type Envelope = CompactQrSeal & { vault: string };

async function cardsApi<T>(input: unknown): Promise<T> {
  const res = await fetch('/api/cards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    cache: 'no-store',
  });
  if (!res.ok)
    throw new Error('Could not process the card. Check the shares and the original QR contents.');
  return res.json();
}

export async function makeCards(heirs: { label: string; shareBps: number }[], vault: string) {
  if (!StrKey.isValidContract(vault)) throw new Error('Invalid Stellar vault.');
  if (
    heirs.length < 1 ||
    heirs.length > 16 ||
    heirs.some(
      (h) =>
        !h.label.trim() || h.label.length > 80 || !Number.isInteger(h.shareBps) || h.shareBps <= 0,
    ) ||
    heirs.reduce((sum, h) => sum + h.shareBps, 0) !== 10000
  ) {
    throw new Error('Give each heir a name and a positive share. All shares must add up to 100%.');
  }
  const keys = heirs.map(({ shareBps }) => {
    const seed = crypto.getRandomValues(new Uint8Array(32));
    const { publicKey, secretKey } = ml_dsa65.keygen(seed);
    secretKey.fill(0);
    return { seed, shareBps, pkHex: Buffer.from(publicKey).toString('hex') };
  });
  const { merkleRootHex: root, seals } = await cardsApi<{
    merkleRootHex: string;
    seals: PublicSeal[];
  }>({
    action: 'plan',
    heirs: keys.map(({ pkHex, shareBps }) => ({ pkHex, shareBps })),
  });
  if (seals.length !== heirs.length || !/^[0-9a-f]{64}$/.test(root))
    throw new Error('Incomplete plan.');
  const cards = await Promise.all(
    seals.map(async (seal, i): Promise<Card> => {
      const { label, shareBps } = heirs[i];
      if (
        seal.shareBps !== shareBps ||
        seal.pkHex !== keys[i].pkHex ||
        seal.merkleRootHex !== root
      ) {
        throw new Error('Card does not match this plan.');
      }
      const payload: Envelope = {
        v: 'AEON-SEAL-V1',
        vault,
        l: label,
        i,
        b: shareBps,
        s: Buffer.from(keys[i].seed).toString('hex'),
        c: seal.claimSalt,
        r: root,
        pe: seal.pathElements,
        pi: seal.pathIndices,
      };
      keys[i].seed.fill(0);
      const qr = JSON.stringify(payload);
      const svg = await QRCode.toString(qr, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' });
      return { label, shareBps, qr, svg };
    }),
  );
  return { root, cards };
}

export function readCard(qr: string): Envelope {
  try {
    if (qr.length > 3000) throw new Error();
    const v: Envelope = JSON.parse(qr);
    if (
      v.v === 'AEON-SEAL-V1' &&
      typeof v.vault === 'string' &&
      StrKey.isValidContract(v.vault) &&
      typeof v.l === 'string' &&
      v.l.length <= 80 &&
      typeof v.s === 'string' &&
      /^[0-9a-f]{64}$/.test(v.s) &&
      typeof v.r === 'string' &&
      /^[0-9a-f]{64}$/.test(v.r) &&
      typeof v.c === 'string' &&
      /^\d{1,75}$/.test(v.c) &&
      Number.isInteger(v.b) &&
      v.b >= 1 &&
      v.b <= 10000 &&
      Number.isInteger(v.i) &&
      v.i >= 0 &&
      v.i < 16 &&
      Array.isArray(v.pe) &&
      v.pe.length === 4 &&
      v.pe.every((x) => typeof x === 'string' && /^\d{1,77}$/.test(x)) &&
      Array.isArray(v.pi) &&
      v.pi.length === 4 &&
      v.pi.every((x, n) => x === ((v.i >> n) & 1))
    )
      return v;
  } catch {}
  throw new Error('Use the complete QR contents or JSON from a live AEON Testnet card.');
}

export async function prepareClaim(qr: string, recipient: string) {
  const {
    s,
    vault,
    r,
    b: shareBps,
    c: claimSalt,
    pe: pathElements,
    pi: pathIndices,
  } = readCard(qr);
  if (!StrKey.isValidEd25519PublicKey(recipient)) throw new Error('Invalid Stellar recipient.');
  const { publicKey, secretKey } = ml_dsa65.keygen(Uint8Array.from(Buffer.from(s, 'hex')));
  try {
    const pkHex = Buffer.from(publicKey).toString('hex');
    const { root, nullifierHex, proof } = await cardsApi<{
      root: string;
      nullifierHex: string;
      proof: EncodedProof;
    }>({
      action: 'prove',
      pkHex,
      shareBps,
      claimSalt,
      pathElements,
      pathIndices,
    });
    if (root !== r || !/^[a-f0-9]{64}$/.test(nullifierHex))
      throw new Error('This card does not match its plan.');
    const bps = Buffer.alloc(4);
    bps.writeUInt32BE(shareBps);
    const delimiter = Buffer.from(':');
    const message = Buffer.concat([
      Buffer.from('AEON_CLAIM_V1:'),
      new Address(vault).toScVal().toXDR(),
      delimiter,
      new Address(recipient).toScVal().toXDR(),
      delimiter,
      Buffer.from(nullifierHex, 'hex'),
      delimiter,
      bps,
    ]);
    const signature = ml_dsa65.sign(Uint8Array.from(message), secretKey, {
      context: new TextEncoder().encode('AEON_P30_HEIR_SEAL'),
    });
    return {
      vault,
      root,
      pkHex,
      signatureHex: Buffer.from(signature).toString('hex'),
      nullifierHex,
      shareBps,
      proof,
    };
  } finally {
    secretKey.fill(0);
  }
}

export async function restoreCards(text: string, vault: string, root: string, owner: string) {
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch {
    throw Error('Choose a valid private JSON backup.');
  }
  if (!Array.isArray(list) || !list.length || list.length > 16)
    throw Error('Select the complete private card backup.');
  const indices = new Set<number>();
  const cards: Card[] = [];
  for (const item of list) {
    if (typeof item !== 'string') throw Error('Unexpected backup format.');
    const data = readCard(item);
    if (data.vault !== vault || data.r !== root || indices.has(data.i))
      throw Error('Backup does not match this vault and allocation.');
    indices.add(data.i);
    await prepareClaim(item, owner);
    cards.push({
      label: data.l,
      shareBps: data.b,
      qr: item,
      svg: await QRCode.toString(item, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' }),
    });
  }
  if (cards.reduce((n, c) => n + c.shareBps, 0) !== 10000) throw Error('The backup is incomplete.');
  return { root, cards };
}
