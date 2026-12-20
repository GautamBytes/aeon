import QRCode from 'qrcode';
import { makeEnvelopes, proveCard } from '../portable/proof';
import { readCard, type Card } from '../src/lib/cards';
export { readCard, type Card };

async function render(qr: string): Promise<Card> {
  const { l: label, b: shareBps } = readCard(qr);
  return {
    label,
    shareBps,
    qr,
    svg: await QRCode.toString(qr, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' }),
  };
}

export async function makeCards(heirs: { label: string; shareBps: number }[], vault: string) {
  const envelopes = await makeEnvelopes(vault, heirs);
  return {
    root: envelopes[0].r,
    cards: await Promise.all(envelopes.map((e) => render(JSON.stringify(e)))),
  };
}

export async function prepareClaim(text: string, recipient: string) {
  readCard(text);
  await import('./resources').then((m) => m.loadProof());
  return proveCard(text, recipient);
}

export async function restoreCards(text: string, vault: string, root: string, owner: string) {
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch {
    throw Error('Choose a valid JSON backup.');
  }
  if (!Array.isArray(list) || list.length === 0 || list.length > 16)
    throw Error('Choose the complete owner backup.');
  const cards: Card[] = [];
  const seen = new Set<number>();
  for (const item of list) {
    if (typeof item !== 'string') throw Error('Invalid backup contents.');
    const card = readCard(item);
    if (card.r !== root || card.vault !== vault || seen.has(card.i))
      throw Error('Backup does not match this vault and allocation.');
    seen.add(card.i);
    await prepareClaim(item, owner);
    cards.push(await render(item));
  }
  if (cards.reduce((sum, c) => sum + c.shareBps, 0) !== 10000)
    throw Error('The backup is incomplete.');
  return { root, cards };
}
