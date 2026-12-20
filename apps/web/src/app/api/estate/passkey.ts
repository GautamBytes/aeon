import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
  type WebAuthnCredential,
} from '@simplewebauthn/server';

export class RequestError extends Error {}

export interface Passkey {
  credential?: WebAuthnCredential;
  pending?: { challenge: string; expires: number; purpose: 'register' | 'heartbeat'; vault: string };
}

export async function passkeyAction(
  state: Passkey,
  origin: string,
  vault: string,
  address: string,
  action: string,
  response: unknown,
) {
  const rpID = new URL(origin).hostname;
  if (action === 'registerOptions') {
    if (state.credential) throw new RequestError('Passkey already enrolled.');
    const options = await generateRegistrationOptions({
      rpID,
      rpName: 'AEON Testnet',
      userName: address,
      attestationType: 'none',
      authenticatorSelection: { userVerification: 'required' },
    });
    state.pending = {
      challenge: options.challenge,
      expires: Date.now() + 120000,
      purpose: 'register',
      vault,
    };
    return { options };
  }
  if (action === 'heartbeatOptions') {
    if (!state.credential) throw new RequestError('Register a passkey first.');
    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: [{ id: state.credential.id }],
      userVerification: 'required',
    });
    state.pending = {
      challenge: options.challenge,
      expires: Date.now() + 120000,
      purpose: 'heartbeat',
      vault,
    };
    return { options };
  }
  const pending = state.pending;
  delete state.pending;
  if (
    !pending ||
    pending.expires <= Date.now() ||
    pending.purpose !== action ||
    pending.vault !== vault
  ) {
    throw new RequestError('Request a new passkey challenge for this vault.');
  }
  const expected = {
    expectedChallenge: pending.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  };
  try {
    if (action === 'register' && !state.credential) {
      const result = await verifyRegistrationResponse({
        ...expected,
        response: response as RegistrationResponseJSON,
      });
      if (result.verified) {
        state.credential = result.registrationInfo.credential;
        return { enrolled: true };
      }
    }
    if (
      action === 'heartbeat' &&
      state.credential &&
      (response as AuthenticationResponseJSON)?.id === state.credential.id
    ) {
      const result = await verifyAuthenticationResponse({
        ...expected,
        credential: state.credential,
        response: response as AuthenticationResponseJSON,
      });
      if (result.verified) {
        state.credential.counter = result.authenticationInfo.newCounter;
        return;
      }
    }
  } catch {
    throw new RequestError('Passkey verification failed. Try again with the original passkey.');
  }
  throw new RequestError('Passkey verification failed.');
}
