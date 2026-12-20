import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { Address, Asset, Keypair, Networks, StrKey, rpc } from '@stellar/stellar-sdk';
import {
  TESTNET_RPC_URL,
  addressScVal,
  bytesScVal,
  fundFriendbot,
  i128ScVal,
  invokeContract,
  loadEncodedVk,
  optionBytesScVal,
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

function xlm(stroops: bigint) {
  return (String(stroops / 10000000n) + '.' + String(stroops % 10000000n).padStart(7, '0')).replace(
    /\.?0+$/,
    '',
  );
}

function parseAmount(amount: unknown) {
  if (typeof amount !== 'string' || !/^\d{1,4}(\.\d{1,7})?$/.test(amount)) {
    throw new RequestError('Enter the test XLM amount with up to seven decimal places.');
  }
  const [whole, fraction = ''] = amount.split('.');
  const value = BigInt(whole + fraction.padEnd(7, '0'));
  if (!value || value > 1_000_000_000n) throw new RequestError('Choose an amount up to 100 test XLM.');
  return value;
}

async function execute(session: Session, origin: string, body: Record<string, unknown>) {
  const { signer, owned } = session;
  const address = signer.publicKey();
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
    const tx = await invokeContract<string>(network, signer, registry, 'deploy_vault', [
      bytesScVal(randomBytes(32)),
      stringScVal(TRACK),
      addressScVal(address),
      addressScVal(Asset.native().contractId(Networks.TESTNET)),
      u64ScVal(seconds),
      vkToScVal(vk),
      optionBytesScVal(null),
    ]);
    owned.set(tx.returnValue, {});
    return { vault: tx.returnValue, hash: tx.hash };
  }
  if (typeof vault !== 'string' || !StrKey.isValidContract(vault))
    throw new RequestError('Enter a valid vault address.');
  const state = owned.get(vault);
  if (action === 'status' || action === 'claim') {
    const { executable } = await network.getContractInstance(vault);
    if (
      executable.type !== 'contractExecutableExternalRef' ||
      Address.fromScAddress(executable.externalRef.executableOwner).toString() !== registry ||
      executable.externalRef.tag.toStringStrict() !== TRACK
    )
      throw new RequestError('This vault is outside the current AEON registry.');
    if (action === 'status') {
      const [cfg, remaining, balance, spent] = await Promise.all([
        simulateRead<{
          beneficiary_root: Uint8Array;
          claimed_bps: number;
          root_sealed: boolean;
          owner: string;
          heartbeat_nonce: bigint;
          inactivity_secs: bigint;
        }>(network, address, vault, 'get_config'),
        simulateRead<bigint>(network, address, vault, 'seconds_until_unlock'),
        simulateRead<bigint>(network, address, vault, 'total_estate_value'),
        nullifier
          ? simulateRead<boolean>(network, address, vault, 'is_nullifier_spent', [
              bytesScVal(hex(nullifier, 32)),
            ])
          : false,
      ]);
      return {
        root: cfg.root_sealed ? Buffer.from(cfg.beneficiary_root).toString('hex') : '',
        remaining: Number(remaining),
        claimedBps: cfg.claimed_bps,
        spent,
        balance: xlm(balance),
        owner: cfg.owner,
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
    const tx = await invokeContract<bigint>(network, signer, vault, 'claim_estate', [
      addressScVal(address),
      u32ScVal(shareBps),
      bytesScVal(hex(body.nullifierHex, 32)),
      bytesScVal(hex(body.pkHex, 1952)),
      bytesScVal(hex(body.signatureHex, 3309)),
      proofToScVal({ a: hex(proof.a, 64), b: hex(proof.b, 128), c: hex(proof.c, 64) }),
    ]);
    return { hash: tx.hash, payout: xlm(tx.returnValue) };
  }
  if (!state) throw new RequestError('Use the owner session that created this vault.');
  switch (action) {
    case 'registerOptions':
    case 'heartbeatOptions':
    case 'register':
      return passkeyAction(state, origin, vault, address, action, body.response);
    case 'heartbeat': {
      if (state.credential) await passkeyAction(state, origin, vault, address, action, body.response);
      const tx = await invokeContract(network, signer, vault, 'heartbeat');
      return { hash: tx.hash };
    }
    case 'deposit': {
      const tx = await invokeContract(network, signer, vault, 'deposit', [
        addressScVal(address),
        i128ScVal(parseAmount(body.amount)),
      ]);
      return { hash: tx.hash };
    }
    case 'seal': {
      const tx = await invokeContract(network, signer, vault, 'seal_beneficiaries', [
        bytesScVal(hex(body.root, 32)),
      ]);
      return { hash: tx.hash };
    }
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
  if (!session) {
    if (body.action !== 'account') return fail('Start a Testnet account in this session first.', 401);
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
  const write = body.action !== 'status' && body.action !== 'account';
  if (write && session.busy) return fail('Wait for your previous transaction to finish.', 409);
  if (write) session.busy = true;
  try {
    const result = await execute(session, origin, body);
    const res = NextResponse.json(result);
    res.cookies.set(COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/api/estate',
      expires: new Date(session.expires),
    });
    return res;
  } catch (err) {
    if (err instanceof RequestError) return fail(err.message);
    const message = String(err);
    if (message.includes('Error(Contract, #9)')) return fail('This heir has already claimed.');
    if (message.includes('Error(Contract, #7)')) return fail('This vault is still active.');
    if (message.includes('Error(Contract, #4)')) return fail('The estate has already opened.');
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
