import { CompactEncrypt, compactDecrypt, decodeProtectedHeader, base64url } from 'jose';

export type Settings = { enabled: boolean; twoPart: boolean; passphrase: string; confirm: string };
export const plainSettings: Settings = {
  enabled: false,
  twoPart: false,
  passphrase: '',
  confirm: '',
};
export type ProtectedCard = { text: string; code?: string; keyFile?: string };
export type Bundle = { cards: ProtectedCard[]; backup: string };
const CARD = 'AEON-CARD-1',
  FACTOR = 'AEON-KEYED-1',
  OWNER = 'AEON-BACKUP-1';
const direct = 'dir',
  enc = 'A256GCM',
  passwordAlg = 'PBES2-HS512+A256KW',
  rounds = 600000;
const encode = (s: string) => new TextEncoder().encode(s);
const decode = (b: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(b);
function envelope(text: string, backup = false) {
  if (text.length > (backup ? 262144 : 16384)) throw Error('File too large.');
  const parsed = JSON.parse(text);
  if (
    parsed?.v !== 'AEON-LOCK-1' ||
    typeof parsed.jwe !== 'string' ||
    Object.keys(parsed).length !== 2
  )
    throw Error('Use an encrypted AEON file.');
  return parsed.jwe as string;
}
function wrap(jwe: string) {
  return JSON.stringify({ v: 'AEON-LOCK-1', jwe });
}
export function isProtected(text: string) {
  try {
    const h = decodeProtectedHeader(envelope(text));
    return h.typ === CARD || h.typ === FACTOR;
  } catch {
    return false;
  }
}
export function isBackup(text: string) {
  try {
    return decodeProtectedHeader(envelope(text, true)).typ === OWNER;
  } catch {
    return false;
  }
}
export function needsKeyFile(text: string) {
  try {
    return decodeProtectedHeader(envelope(text)).typ === FACTOR;
  } catch {
    return false;
  }
}
function keyBytes(input: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(input)) throw Error('Invalid code');
  const bytes = base64url.decode(input);
  if (base64url.encode(bytes) !== input) throw Error('Invalid code');
  return bytes;
}
async function lock(text: string, typ: string, key: Uint8Array) {
  const clear = encode(text);
  try {
    return await new CompactEncrypt(clear)
      .setProtectedHeader({ alg: direct, enc, typ })
      .encrypt(key);
  } finally {
    clear.fill(0);
  }
}
async function open(jwe: string, typ: string, key: Uint8Array) {
  try {
    const h = decodeProtectedHeader(jwe);
    if (h.typ !== typ || h.alg !== direct || h.enc !== enc || Object.keys(h).length !== 3)
      throw Error('Invalid header');
    const { plaintext } = await compactDecrypt(jwe, key, {
      keyManagementAlgorithms: [direct],
      contentEncryptionAlgorithms: [enc],
    });
    try {
      return decode(plaintext);
    } finally {
      plaintext.fill(0);
    }
  } finally {
    key.fill(0);
  }
}
export async function protectCards(original: string[], twoPart: boolean): Promise<ProtectedCard[]> {
  if (!original.length || original.length > 16) throw Error('Choose one to sixteen cards.');
  return Promise.all(
    original.map(async (item) => {
      if (item.length > 3000) throw Error('Card is too large.');
      const code = crypto.getRandomValues(new Uint8Array(32));
      const factor = twoPart ? crypto.getRandomValues(new Uint8Array(32)) : null;
      try {
        const inner = await lock(item, CARD, code);
        const jwe = factor ? await lock(inner, FACTOR, factor) : inner;
        const text = wrap(jwe);
        const result: ProtectedCard = { text, code: base64url.encode(code) };
        if (factor)
          result.keyFile = JSON.stringify({ v: 'AEON-KEY-1', key: base64url.encode(factor) });
        if ((await unlockCard(text, result.code!, result.keyFile)) !== item)
          throw Error('Card verification failed.');
        return result;
      } finally {
        code.fill(0);
        factor?.fill(0);
      }
    }),
  );
}
export async function unlockCard(text: string, code: string, keyFile?: string) {
  try {
    let jwe = envelope(text);
    if (needsKeyFile(text)) {
      if (!keyFile || keyFile.length > 512) throw Error();
      const file = JSON.parse(keyFile);
      if (file?.v !== 'AEON-KEY-1' || typeof file.key !== 'string') throw Error();
      jwe = await open(jwe, FACTOR, keyBytes(file.key));
    }
    return await open(jwe, CARD, keyBytes(code.trim()));
  } catch {
    throw Error(
      'Could not unlock this card. Check the code, any required key file and the original card.',
    );
  }
}
export function checkSettings(settings: Settings) {
  if (!settings.enabled) return;
  if (settings.passphrase.trim().length < 16 || settings.passphrase.length > 256)
    throw Error('Use a unique backup passphrase of 16 to 256 characters.');
  if (settings.passphrase !== settings.confirm) throw Error('The backup passphrases do not match.');
}
export async function protectPlan(
  original: string[],
  settings: Settings,
): Promise<Bundle | undefined> {
  if (!settings.enabled) return;
  checkSettings(settings);
  const cards = await protectCards(original, settings.twoPart);
  const password = encode(settings.passphrase.normalize('NFC'));
  const payload = encode(JSON.stringify({ original, files: cards.map((c) => c.text) }));
  try {
    const jwe = await new CompactEncrypt(payload)
      .setProtectedHeader({ alg: passwordAlg, enc, typ: OWNER })
      .setKeyManagementParameters({ p2c: rounds })
      .encrypt(password);
    const backup = wrap(jwe);
    if (backup.length > 262144) throw Error('Backup too large. Shorten the names and retry.');
    return { cards, backup };
  } finally {
    password.fill(0);
    payload.fill(0);
  }
}
export async function openBackup(
  text: string,
  passphrase: string,
): Promise<{ original: string[]; bundle: Bundle }> {
  const password = encode(passphrase.normalize('NFC'));
  try {
    const jwe = envelope(text, true);
    const h = decodeProtectedHeader(jwe);
    if (
      h.typ !== OWNER ||
      h.alg !== passwordAlg ||
      h.enc !== enc ||
      h.p2c !== rounds ||
      typeof h.p2s !== 'string' ||
      h.p2s.length !== 22 ||
      Object.keys(h).length !== 5
    )
      throw Error();
    const { plaintext } = await compactDecrypt(jwe, password, {
      keyManagementAlgorithms: [passwordAlg],
      contentEncryptionAlgorithms: [enc],
      maxPBES2Count: rounds,
    });
    try {
      const { original, files } = JSON.parse(decode(plaintext));
      if (
        !Array.isArray(original) ||
        original.length < 1 ||
        original.length > 16 ||
        !original.every((item) => typeof item === 'string' && item.length <= 3000) ||
        !Array.isArray(files) ||
        files.length !== original.length ||
        !files.every((item) => typeof item === 'string' && isProtected(item))
      )
        throw Error();
      return {
        original,
        bundle: { backup: text, cards: files.map((file: string) => ({ text: file })) },
      };
    } finally {
      plaintext.fill(0);
    }
  } catch {
    throw Error('Could not open this owner backup. Check the original file and backup passphrase.');
  } finally {
    password.fill(0);
  }
}
