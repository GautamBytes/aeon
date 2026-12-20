import { p256 } from '@noble/curves/p256';
import { Buffer } from 'buffer';

// A device approval in this tab only. The temporary Stellar key signs the heartbeat.
const credentials = new Map<string, { id: ArrayBuffer; publicKey: Uint8Array }>();
const idFor = (vault: string, address: string) => vault + '/' + address;
const challenge = () => crypto.getRandomValues(new Uint8Array(32));
export function passkeyEnrolled(vault: string, address: string) {
  return credentials.has(idFor(vault, address));
}
async function verifyContext(raw: ArrayBuffer, auth: ArrayBuffer, nonce: Uint8Array, type: string) {
  const client = JSON.parse(new TextDecoder().decode(raw));
  const rp = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)),
  );
  const data = new Uint8Array(auth);
  if (
    client.origin !== location.origin ||
    client.type !== type ||
    client.crossOrigin ||
    client.challenge !==
      Buffer.from(nonce)
        .toString('base64')
        .replace(/=+$/, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_') ||
    data.length < 37 ||
    !rp.every((v, i) => data[i] === v) ||
    (data[32] & 5) !== 5
  )
    throw Error('Device verification did not match this tab.');
}
export async function enrollDevice(vault: string, address: string) {
  if (!window.PublicKeyCredential || !navigator.credentials)
    throw Error('Use a browser with passkeys or check in directly.');
  const nonce = challenge();
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { name: 'AEON Testnet', id: location.hostname },
      user: {
        id: challenge(),
        name: 'Test vault ' + vault.slice(-8),
        displayName: 'AEON disposable check-in',
      },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      challenge: nonce,
      authenticatorSelection: { userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw Error('Passkey registration cancelled.');
  const response = credential.response as AuthenticatorAttestationResponse;
  const spki = response.getPublicKey?.();
  if (!spki || response.getPublicKeyAlgorithm() !== -7)
    throw Error('Use an ES256-compatible passkey.');
  await verifyContext(
    response.clientDataJSON,
    response.getAuthenticatorData(),
    nonce,
    'webauthn.create',
  );
  const key = await crypto.subtle.importKey(
    'spki',
    spki,
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['verify'],
  );
  credentials.set(idFor(vault, address), {
    id: credential.rawId,
    publicKey: new Uint8Array(await crypto.subtle.exportKey('raw', key)),
  });
}
export async function approveCheckIn(vault: string, address: string) {
  const saved = credentials.get(idFor(vault, address));
  if (!saved) return;
  const nonce = challenge();
  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: nonce,
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: saved.id }],
      userVerification: 'required',
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!credential || !Buffer.from(credential.rawId).equals(Buffer.from(saved.id)))
    throw Error('Check-in cancelled.');
  const response = credential.response as AuthenticatorAssertionResponse;
  await verifyContext(response.clientDataJSON, response.authenticatorData, nonce, 'webauthn.get');
  const digest = await crypto.subtle.digest('SHA-256', response.clientDataJSON);
  const message = Buffer.concat([Buffer.from(response.authenticatorData), Buffer.from(digest)]);
  if (
    !p256.verify(new Uint8Array(response.signature), message, saved.publicKey, {
      prehash: true,
      lowS: false,
      format: 'der',
    })
  )
    throw Error('Passkey approval could not be verified.');
}
