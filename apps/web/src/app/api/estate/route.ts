import { payable, stroops } from '../../../lib/money';
import { prepare, submit } from './external';
import { formatXlm as xlm, distributable } from './amounts';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import {
  Address,
  Asset,
  Contract,
  type xdr,
  Keypair,
  Networks,
  StrKey,
  rpc,
} from '@stellar/stellar-sdk';
import {
  TESTNET_RPC_URL,
  PendingTransactionError,
  retryRpcRead,
  addressScVal,
  bytesScVal,
  fundFriendbot,
  i128ScVal,
  invokeContract,
  loadEncodedVk,
  optionBytesScVal,
  optionAddressScVal,
  proofToScVal,
  simulateRead,
  stringScVal,
  u32ScVal,
  u64ScVal,
  vkToScVal,
} from '@aeon/sdk';
import { passkeyAction, RequestError, type Passkey } from './passkey';

export const runtime = 'nodejs';
const COOKIE = 'aeon-testnet';
const LIFETIME = 2 * 3600;
const TRACK = 'aeon-vault-stable';
type Session = {
  signer: Keypair;
  expires: number;
  busy: boolean;
  owned: Map<string, Passkey>;
};
const sessions = new Map<string, Session>();
const network = new rpc.Server(TESTNET_RPC_URL);

function hex(value: unknown, size: number) {
  if (typeof value !== 'string' || value.length !== size * 2 || !/^[a-f0-9]+$/i.test(value)) {
    throw new RequestError('Invalid credential format. Load the complete original card.');
  }
  return value;
}

function parseAmount(amount: unknown) {
  if (typeof amount !== 'string' || !payable(amount))
    throw new RequestError('Choose 0.001 to 100 test XLM with up to seven decimal places.');
  return stroops(amount);
}

async function execute(session: Session, origin: string, body: Record<string, unknown>) {
  const { signer, owned } = session;
  const address = signer.publicKey();
  const external = typeof body.external === 'string' && body.external !== '';
  const call = async <T = unknown>(contract: string, method: string, args: xdr.ScVal[] = []) => {
    if (external) return prepare(network, address, contract, method, args);
    return invokeContract<T>(network, signer, contract, method, args);
  };
  if (body.action === 'submit' && external) return submit(network, address, body.signed);
  if (body.action === 'resume') return { address, vaults: [...owned.keys()].reverse() };
  if (body.action === 'account' && external) {
    try {
      await retryRpcRead(() => network.getAccount(address));
    } catch {
      throw new RequestError('Use a funded Stellar Testnet account in Varial.');
    }
  }
  const { vault, action, nullifier, seconds } = body;
  if (action === 'account') return { address };
  const project = path.resolve(process.cwd(), '../..');
  const deployment = JSON.parse(
    readFileSync(path.join(project, 'deployments/testnet-latest.json'), 'utf8'),
  );
  const registry = deployment.contracts.aeonRegistry;
  if (action === 'create') {
    if (
      typeof seconds !== 'number' ||
      !Number.isSafeInteger(seconds) ||
      seconds < 1 ||
      seconds > 31536000
    ) {
      throw new RequestError('Choose an inactivity period of one second to one year.');
    }
    const vk = loadEncodedVk(path.join(project, 'circuits/artifacts'));
    const tx = await call<string>(registry, 'deploy_vault', [
      bytesScVal(randomBytes(32)),
      stringScVal(TRACK),
      addressScVal(address),
      addressScVal(Asset.native().contractId(Networks.TESTNET)),
      u64ScVal(seconds),
      vkToScVal(vk),
      optionBytesScVal(null),
    ]);
    if ('unsigned' in tx) return tx;
    owned.set(tx.returnValue, {});
    return { vault: tx.returnValue, hash: tx.hash };
  }
  if (typeof vault !== 'string' || !StrKey.isValidContract(vault))
    throw new RequestError('Enter a valid vault address.');
  const state = owned.get(vault);
  const legacyId = JSON.parse(
    readFileSync(path.join(project, 'deployments/testnet-legacy.json'), 'utf8'),
  ).contracts.aeonRegistry;
  const { executable } = await retryRpcRead(() => network.getContractInstance(vault));
  const ownerRef =
    executable.type === 'contractExecutableExternalRef'
      ? Address.fromScAddress(executable.externalRef.executableOwner).toString()
      : '';
  const legacy = ownerRef === legacyId;
  const original = ownerRef === 'CBE2HU3NRR2VDDB64OUTE7TFSF3TZYX4KDNSLNV3D7Y7F3F377CVCVUP';
  if (
    executable.type !== 'contractExecutableExternalRef' ||
    (!legacy && !original && ownerRef !== registry) ||
    executable.externalRef.tag.toStringStrict() !== TRACK
  )
    throw new RequestError('This vault is outside the current AEON registry.');
  const read = async () =>
    simulateRead<{
      beneficiary_root: Uint8Array;
      claimed_bps: number;
      root_sealed: boolean;
      owner: string;
      heartbeat_nonce: bigint;
      inactivity_secs: bigint;
      guardian?: string;
      hold_secs?: bigint;
      guardian_delay_secs?: bigint;
      last_heartbeat: bigint;
      unlocked_snapshot_balance: bigint;
      remaining_snapshot?: bigint;
    }>(network, address, vault, 'get_config');
  if (action === 'status' || action === 'claim' || action === 'rehearse') {
    if (action === 'status') {
      const [cfg, remaining, balance, spent, ttl] = await Promise.all([
        read(),
        simulateRead<bigint>(network, address, vault, 'seconds_until_unlock'),
        simulateRead<bigint>(network, address, vault, 'total_estate_value'),
        nullifier
          ? simulateRead<boolean>(network, address, vault, 'is_nullifier_spent', [
              bytesScVal(hex(nullifier, 32)),
            ])
          : false,
        network
          .getLedgerEntries(new Contract(vault).getFootprint())
          .then((r) => {
            const expiry = r.entries[0]?.liveUntilLedgerSeq;
            return expiry === undefined ? null : Math.max(0, expiry - r.latestLedger);
          })
          .catch(() => null),
      ]);
      return {
        root: cfg.root_sealed ? Buffer.from(cfg.beneficiary_root).toString('hex') : '',
        remaining: Number(remaining),
        claimedBps: cfg.claimed_bps,
        spent,
        balance: xlm(balance),
        owner: cfg.owner,
        snapshot: xlm(cfg.unlocked_snapshot_balance),
        remainingSnapshot: 'remaining_snapshot' in cfg
          ? cfg.remaining_snapshot == null ? null : xlm(cfg.remaining_snapshot)
          : undefined,
        guardian: cfg.guardian ?? null,
        guardianDelay: Number(cfg.guardian_delay_secs ?? 0),
        holdSecs: Number(cfg.hold_secs ?? 0),
        ttlLedgers: ttl,
        legacy,
        lastHeartbeat: Number(cfg.last_heartbeat),
        enrolled: Boolean(state?.credential),
        heartbeatNonce: Number(cfg.heartbeat_nonce),
        seconds: Number(cfg.inactivity_secs),
      };
    }
    const { shareBps, proof } = body;
    if (
      typeof shareBps !== 'number' ||
      !Number.isInteger(shareBps) ||
      shareBps < 1 ||
      shareBps > 10000 ||
      !proof ||
      typeof proof !== 'object' ||
      !('a' in proof && 'b' in proof && 'c' in proof)
    ) {
      throw new RequestError('Provide a valid share and claim proof.');
    }
    if (body.recipient !== undefined && body.recipient !== address)
      throw new RequestError('The recipient account changed. Check the card again.');
    const claimArgs = [
      addressScVal(address),
      u32ScVal(shareBps),
      bytesScVal(hex(body.nullifierHex, 32)),
      bytesScVal(hex(body.pkHex, 1952)),
      bytesScVal(hex(body.signatureHex, 3309)),
      proofToScVal({ a: hex(proof.a, 64), b: hex(proof.b, 128), c: hex(proof.c, 64) }),
    ];
    const predicted = await simulateRead<bigint>(
      network,
      address,
      vault,
      'claim_estate',
      claimArgs,
    );
    if (predicted <= 0n)
      throw new RequestError('This share rounds to zero. No payout was submitted.');
    if (action === 'rehearse') return { payout: xlm(predicted) };
    const tx = await call<bigint>(vault, 'claim_estate', claimArgs);
    if ('unsigned' in tx) return tx;
    return { hash: tx.hash, payout: xlm(tx.returnValue) };
  }
  if (action === 'emergency') {
    if (
      !Number.isSafeInteger(seconds) ||
      typeof seconds !== 'number' ||
      seconds < 1 ||
      seconds > 604800
    )
      throw new RequestError('Choose a hold of 1 second to 7 days.');
    return call(vault, 'emergency_hold', [u64ScVal(seconds)]);
  }
  if (action === 'extend') return call(vault, 'renew_ttl');
  if (action === 'extendRegistry') return call(ownerRef, 'bump_ref_ttl', [stringScVal(TRACK)]);
  if (external) {
    if ((await read()).owner !== address)
      throw new RequestError('Connect the owner wallet to modify this vault.');
  } else if (!state) throw new RequestError('Use the owner session that created this vault.');
  switch (action) {
    case 'registerOptions':
    case 'heartbeatOptions':
    case 'register':
      if (!state) throw new RequestError('Use Varial directly to sign check-ins.');
      return passkeyAction(state, origin, vault, address, action, body.response);
    case 'heartbeat':
      if (state?.credential)
        await passkeyAction(state, origin, vault, address, action, body.response);
      return call(vault, 'heartbeat');
    case 'surplus':
      return call(vault, 'recover_surplus');
    case 'deposit':
      return call(vault, 'deposit', [addressScVal(address), i128ScVal(parseAmount(body.amount))]);
    case 'seal': {
      const cfg = await read();
      const current = cfg.root_sealed ? Buffer.from(cfg.beneficiary_root).toString('hex') : '';
      if (current !== (body.previousRoot ?? ''))
        throw new RequestError('The plan changed. Refresh before replacing cards.');
      const balance = await simulateRead<bigint>(network, address, vault, 'total_estate_value');
      if (!distributable(body.shares, balance))
        throw new RequestError('Shares must total 100% with at least one stroop per heir.');
      return call(vault, 'seal_beneficiaries', [bytesScVal(hex(body.root, 32))]);
    }
    case 'guardian': {
      const guardian = body.guardian;
      if (
        guardian !== null &&
        (typeof guardian !== 'string' ||
          !StrKey.isValidEd25519PublicKey(guardian) ||
          guardian === address)
      )
        throw new RequestError('Use a different G-address for the guardian.');
      return call(vault, 'set_guardian', [optionAddressScVal(guardian)]);
    }
    case 'interval':
    case 'delay':
      if (
        typeof seconds !== 'number' ||
        !Number.isSafeInteger(seconds) ||
        seconds < (action === 'interval' ? 1 : 0) ||
        seconds > 31536000
      )
        throw new RequestError('Choose a duration up to one year.');
      return call(vault, action === 'interval' ? 'set_inactivity_secs' : 'set_guardian_delay', [
        u64ScVal(seconds),
      ]);
    default:
      throw new RequestError('Unknown estate action.');
  }
}

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(req: NextRequest) {
  const host = req.headers.get('host');
  const origin = req.headers.get('origin');
  if (
    !host ||
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
    origin !== 'http://' + host ||
    !req.headers.get('content-type')?.startsWith('application/json')
  ) {
    return fail('Use AEON on localhost with the same origin.', 403);
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.action !== 'string') return fail('Expected a JSON estate action.');
  const now = Date.now();
  for (const [key, session] of sessions)
    if (!session.busy && session.expires < now) sessions.delete(key);
  let token = req.cookies.get(COOKIE)?.value ?? '';
  let session = sessions.get(token);
  const external = body.external;
  if (external !== undefined && external !== '') {
    if (typeof external !== 'string' || !StrKey.isValidEd25519PublicKey(external))
      return fail('Invalid Varial account.');
    session = {
      signer: Keypair.fromPublicKey(external),
      busy: false,
      owned: new Map(),
      expires: now,
    };
  }
  if (!session && body.action === 'resume') return NextResponse.json({ address: '', vaults: [] });
  if (!session && body.action === 'status') {
    const deployment = JSON.parse(
      readFileSync(path.resolve(process.cwd(), '../../deployments/testnet-latest.json'), 'utf8'),
    );
    session = {
      signer: Keypair.fromPublicKey(deployment.accounts.owner),
      busy: false,
      owned: new Map(),
      expires: now,
    };
  }
  if (!session) {
    if (body.action !== 'account')
      return fail('Start a Testnet account in this session first.', 401);
    if (sessions.size >= 48) return fail('Local demo is at capacity.', 429);
    token = randomBytes(32).toString('hex');
    session = {
      signer: Keypair.random(),
      expires: now + LIFETIME * 1000,
      busy: true,
      owned: new Map(),
    };
    sessions.set(token, session);
    try {
      await fundFriendbot(session.signer.publicKey());
    } catch {
      sessions.delete(token);
      return fail('Stellar Friendbot could not fund a test account. Please retry.', 503);
    }
    session.busy = false;
  }
  const write = !['status', 'account', 'resume', 'rehearse'].includes(body.action);
  if (write && session.busy) return fail('Wait for your previous transaction to finish.', 409);
  if (write) session.busy = true;
  try {
    const result = await execute(session, origin, body);
    const res = NextResponse.json(
      result && 'returnValue' in result ? { hash: result.hash } : result,
    );
    if (!external && session.expires > now)
      res.cookies.set(COOKIE, token, {
        httpOnly: true,
        sameSite: 'strict',
        path: '/api/estate',
        expires: new Date(session.expires),
      });
    return res;
  } catch (err) {
    if (err instanceof PendingTransactionError) return fail(err.message, 503);
    if (err instanceof RequestError) return fail(err.message);
    const message = String(err);
    if (message.includes('Error(Contract, #9)')) return fail('This heir has already claimed.');
    if (message.includes('Error(Contract, #7)')) return fail('This vault is still active.');
    if (message.includes('Error(Contract, #4)')) return fail('The estate has already opened.');
    if (message.includes('Error(Contract, #16)'))
      return fail('Share rounds to zero. No payout was made.');
    if (message.includes('Error(Contract, #17)'))
      return fail('Only the appointed guardian can request this hold.');
    if (message.includes('Error(Contract, #18)'))
      return fail('This hold is not available. Check the deadline and prior hold.');
    if (message.includes('Simulation error'))
      return fail('Testnet rejected this operation. Check the vault, card and available balance.');
    return fail(
      'Could not confirm this Testnet request. Check the latest vault state before retrying.',
      502,
    );
  } finally {
    if (write) session.busy = false;
  }
}
