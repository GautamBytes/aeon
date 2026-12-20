import { Networks, StrKey, Transaction } from '@stellar/stellar-sdk/base';

const KEY = 'aeon.freighter.testnet';
export function freighterAddress(): string {
  return typeof window === 'undefined' ? '' : sessionStorage.getItem(KEY) || '';
}

async function testnet() {
  const api = await import('@stellar/freighter-api');
  const network = await api.getNetworkDetails();
  if (network.error || network.networkPassphrase !== Networks.TESTNET)
    throw Error('Switch Freighter to Stellar Testnet and reconnect.');
  return api;
}

export async function connectFreighter() {
  const api = await import('@stellar/freighter-api');
  const access = await api.requestAccess();
  if (access.error || !StrKey.isValidEd25519PublicKey(access.address))
    throw Error('Install or unlock Freighter and allow this site to connect.');
  await testnet();
  await post('account', {}, access.address);
  sessionStorage.setItem(KEY, access.address);
  return access.address;
}

export function disconnectFreighter() {
  sessionStorage.removeItem(KEY);
}

async function post(action: string, fields: Record<string, unknown>, external: string) {
  const response = await fetch('/api/estate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...fields, action, external }),
  });
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('No response from your local wallet service. Check the ledger before retrying.');
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Check your Testnet balance and retry.');
  return data;
}

export async function request<T>(action: string, fields: Record<string, unknown> = {}): Promise<T> {
  const external = freighterAddress();
  let data = await post(action, fields, external);
  if (!external) return data;
  const key = KEY + '.vaults.' + external;
  if (action === 'resume') {
    data.vaults = JSON.parse(localStorage.getItem(key) || '[]');
  }
  if (data.unsigned) {
    const api = await testnet();
    const active = await api.getAddress();
    const unsigned = new Transaction(data.unsigned, Networks.TESTNET);
    if (
      active.error ||
      active.address !== external ||
      unsigned.source !== external ||
      unsigned.operations.length !== 1
    )
      throw Error('Your wallet account changed. Reconnect before signing.');
    const result = await api.signTransaction(data.unsigned, {
      address: external,
      networkPassphrase: Networks.TESTNET,
    });
    if (result.error || !result.signedTxXdr || result.signerAddress !== external)
      throw Error('Freighter did not sign with the connected Testnet account.');
    const signed = new Transaction(result.signedTxXdr, Networks.TESTNET);
    const expected = unsigned.hash();
    if (!signed.hash().every((byte, i) => byte === expected[i]))
      throw Error('Signed transaction differs from the review.');
    data = await post('submit', { signed: result.signedTxXdr }, external);
    if (data.vault) {
      try {
        localStorage.setItem(
          key,
          JSON.stringify(
            [data.vault, ...JSON.parse(localStorage.getItem(key) || '[]')].slice(0, 100),
          ),
        );
      } catch {
        /* The ledger is authoritative even when storage is disabled. */
      }
    }
  }
  return data;
}
