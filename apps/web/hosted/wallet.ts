import { Networks, StrKey, Transaction, nativeToScVal, xdr } from '@stellar/stellar-sdk/base';
import { Buffer } from 'buffer';
import currentDeployment from '../../../deployments/testnet-latest.json';
import previousDeployment from '../../../deployments/testnet-legacy.json';
import { payable, stroops } from '../src/lib/money';
import { distributable, formatXlm } from '../src/app/api/estate/amounts';
import { inspectStorage } from '../src/app/api/estate/storage';
import {
  wallet,
  rpc,
  address,
  track,
  registryFor,
  xlm,
  bytes,
  inspect,
  simulate,
  read,
  type Claim,
} from '../portable/chain';
import { approveCheckIn, passkeyEnrolled } from './passkey';

type Session = { client: ReturnType<typeof wallet>; external: boolean; vaults: string[] };
let session: Session | undefined;
let connecting = false;
type Config = {
  token: string;
  owner: string;
  guardian?: string;
  root_sealed: boolean;
  beneficiary_root: Uint8Array;
  heartbeat_nonce: bigint;
  hold_secs?: bigint;
  guardian_delay_secs?: bigint;
  inactivity_secs: bigint;
  last_heartbeat: bigint;
  unlocked_snapshot_balance: bigint;
  claimed_bps: number;
  remaining_snapshot?: bigint;
};
const root = (cfg: Config) =>
  cfg.root_sealed ? Buffer.from(cfg.beneficiary_root).toString('hex') : '';

export function varialAddress() {
  return session?.external ? session.client.address : '';
}
async function varial() {
  const sdk = await import('@stellar/varial-sdk');
  const api = typeof sdk.requestAccess === 'function' ? sdk : sdk.default;
  if (
    !api ||
    typeof api.requestAccess !== 'function' ||
    typeof api.getNetworkDetails !== 'function'
  )
    throw Error('Varial could not load in this browser.');
  return api;
}
async function testnet() {
  const api = await varial();
  const network = await api.getNetworkDetails();
  if (network.error || network.networkPassphrase !== Networks.TESTNET)
    throw Error('Switch Varial to Stellar Testnet and reconnect.');
  return api;
}
async function sign(tx: Transaction, id: string) {
  const api = await testnet();
  const active = await api.getAddress();
  if (
    active.error ||
    active.address !== id ||
    id !== varialAddress() ||
    tx.source !== id ||
    tx.operations.length !== 1
  )
    throw Error('The connected wallet changed. Reconnect before signing.');
  const result = await api.signTransaction(tx.toXDR(), {
    address: id,
    networkPassphrase: Networks.TESTNET,
  });
  if (result.error || result.signerAddress !== id || !result.signedTxXdr)
    throw Error('Varial did not sign the requested transaction.');
  const signed = new Transaction(result.signedTxXdr, Networks.TESTNET);
  const hash = tx.hash();
  if (
    !signed.signatures.length ||
    !signed.hash().every((b, i) => b === hash[i]) ||
    id !== varialAddress()
  )
    throw Error('The transaction or wallet changed during approval.');
  return signed;
}
export async function connectVarial() {
  if (connecting) throw Error('Wait for the open connection request.');
  connecting = true;
  try {
    const api = await varial();
    const result = await api.requestAccess();
    const id = result.address;
    if (result.error || !StrKey.isValidEd25519PublicKey(id))
      throw Error('Install or unlock Varial and allow this site to connect.');
    await testnet();
    await read(() => rpc.getAccount(id)).catch(() => {
      throw Error('Use a funded Stellar Testnet account in Varial.');
    });
    session = {
      client: wallet({ address: id, sign: (tx) => sign(tx, id) }),
      external: true,
      vaults: [],
    };
    return id;
  } finally {
    connecting = false;
  }
}
export function disconnectVarial() {
  if (session?.external) session = undefined;
}
function seconds(value: unknown, min = 1, max = 31536000) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw Error('Choose a valid waiting period.');
  return value;
}

function isClaim(value: Record<string, unknown>): value is Claim {
  const proof = value.proof;
  return (
    typeof value.vault === 'string' &&
    typeof value.root === 'string' &&
    typeof value.shareBps === 'number' &&
    typeof value.nullifierHex === 'string' &&
    typeof value.pkHex === 'string' &&
    typeof value.signatureHex === 'string' &&
    typeof proof === 'object' &&
    proof !== null &&
    'a' in proof &&
    typeof proof.a === 'string' &&
    'b' in proof &&
    typeof proof.b === 'string' &&
    'c' in proof &&
    typeof proof.c === 'string'
  );
}

async function execute(action: string, f: Record<string, unknown>) {
  if (action === 'resume')
    return { address: session?.client.address ?? '', vaults: session?.vaults.slice() ?? [] };
  if (action === 'account') {
    if (connecting) throw Error('Wait for the wallet connection to finish.');
    const active = (session ??= { client: wallet(), external: false, vaults: [] });
    await active.client.fund();
    if (active !== session) throw Error('Wallet changed. Please reconnect.');
    return { address: active.client.address };
  }
  const active = session;
  const client = active?.client;
  const id = client?.address ?? currentDeployment.accounts.owner;
  if (action === 'create' && active && client) {
    const created = await client.create(seconds(f.seconds));
    if (!active.vaults.includes(created.vault)) active.vaults.unshift(created.vault);
    return created;
  }
  const vault = f.vault;
  if (typeof vault !== 'string' || !StrKey.isValidContract(vault))
    throw Error('Enter a valid vault address.');
  if ((action === 'claim' || action === 'rehearse') && client) {
    if (f.recipient !== id) throw Error('The recipient changed. Check this card again.');
    const reviewedAmount = f.reviewedAmount;
    if (!isClaim(f)) throw Error('Use an original AEON Testnet card.');
    const proof = f;
    if (action === 'claim') {
      if (typeof reviewedAmount !== 'string') throw Error('Review this payout before submitting.');
      const { amount, hash } = await client.claim(proof, id, reviewedAmount);
      return { payout: amount, hash };
    }
    const quote = await inspect(proof, id);
    if (quote.spent || quote.remaining)
      throw Error('The share is spent or the vault is still locked.');
    return { payout: quote.amount };
  }
  const [account, registry] = await Promise.all([
    read(() => rpc.getAccount(id)),
    registryFor(vault),
  ]);
  const query = async (method: string, args: xdr.ScVal[] = []) =>
    (await simulate(account, vault, method, args)).value;
  const config = async () => {
    const cfg: Config = await query('get_config');
    if (cfg.token !== xlm) throw Error('Only native Testnet XLM vaults are supported.');
    return cfg;
  };
  if (action === 'status') {
    const [cfg, remaining, balance, spent, storage] = await Promise.all([
      config(),
      query('seconds_until_unlock'),
      query('total_estate_value'),
      typeof f.nullifier === 'string'
        ? query('is_nullifier_spent', [bytes(f.nullifier, 32)])
        : false,
      f.nullifier ? null : inspectStorage(rpc, vault, registry, track).catch(() => null),
    ]);
    return {
      root: root(cfg),
      owner: cfg.owner,
      balance: formatXlm(balance),
      remaining: Number(remaining),
      spent,
      claimedBps: cfg.claimed_bps,
      snapshot: formatXlm(cfg.unlocked_snapshot_balance),
      remainingSnapshot:
        'remaining_snapshot' in cfg
          ? cfg.remaining_snapshot == null
            ? null
            : formatXlm(cfg.remaining_snapshot)
          : undefined,
      guardian: cfg.guardian ?? null,
      guardianDelay: Number(cfg.guardian_delay_secs ?? 0),
      holdSecs: Number(cfg.hold_secs ?? 0),
      storage,
      ttlLedgers:
        storage?.until.vault == null ? null : Math.max(0, storage.until.vault - storage.ledger),
      legacy: registry === previousDeployment.contracts.aeonRegistry,
      lastHeartbeat: Number(cfg.last_heartbeat),
      seconds: Number(cfg.inactivity_secs),
      heartbeatNonce: Number(cfg.heartbeat_nonce),
      enrolled: !!active && !active.external && passkeyEnrolled(vault, id),
    };
  }
  if (!active || !client || session !== active)
    throw Error('Open or reconnect your Testnet wallet first.');
  const call = (method: string, args: xdr.ScVal[] = []) => client.manage(vault, method, args);
  const u64 = (n: number) => nativeToScVal(BigInt(n), { type: 'u64' });
  if (action === 'extend') return call('renew_ttl');
  if (action === 'extendRegistry')
    return client.manage(registry, 'bump_ref_ttl', [xdr.ScVal.scvString(track)]);
  if (action === 'emergency') return call('emergency_hold', [u64(seconds(f.seconds, 1, 604800))]);
  const cfg = await config();
  if (cfg.owner !== id || session !== active) throw Error('Reconnect the original owner wallet.');
  switch (action) {
    case 'heartbeat':
      if (!active.external) await approveCheckIn(vault, id);
      if (session !== active) throw Error('Wallet changed. Check in again.');
      return call('heartbeat');
    case 'surplus':
      return call('recover_surplus');
    case 'guardian':
      if (f.guardian === null) return call('set_guardian', [xdr.ScVal.scvVoid()]);
      if (
        typeof f.guardian !== 'string' ||
        f.guardian === id ||
        !StrKey.isValidEd25519PublicKey(f.guardian)
      )
        throw Error('Choose a different funded G address.');
      return call('set_guardian', [address(f.guardian)]);
    case 'delay':
      return call('set_guardian_delay', [u64(seconds(f.seconds, 0))]);
    case 'interval':
      return call('set_inactivity_secs', [u64(seconds(f.seconds))]);
    case 'deposit':
      if (typeof f.amount !== 'string' || !payable(f.amount))
        throw Error('Choose 0.001 to 100 test XLM.');
      if ((await query('total_estate_value')) !== 0n)
        throw Error('Vault already funded. Refresh the balance before proceeding.');
      return call('deposit', [address(id), nativeToScVal(stroops(f.amount), { type: 'i128' })]);
    case 'seal':
      if (typeof f.root !== 'string' || root(cfg) !== (f.previousRoot ?? ''))
        throw Error('Plan changed. Refresh the vault first.');
      if (!distributable(f.shares, await query('total_estate_value')))
        throw Error('Allocate a positive amount to every heir and exactly 100% in total.');
      return call('seal_beneficiaries', [bytes(f.root, 32)]);
    default:
      throw Error('Unsupported browser wallet operation.');
  }
}
export async function request<T>(action: string, fields: Record<string, unknown> = {}): Promise<T> {
  return (await execute(action, fields)) as T;
}
