import {
  Account,
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  type Transaction,
  nativeToScVal,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk/base';
import { Api, Server, assembleTransaction } from '@stellar/stellar-sdk/rpc';
import { Buffer } from 'buffer';
import vk from '../../../circuits/artifacts/verification_key.json';
import currentDeployment from '../../../deployments/testnet-latest.json';
import previousDeployment from '../../../deployments/testnet-legacy.json';
import { formatXlm } from '../src/app/api/estate/amounts';

export type Claim = {
  vault: string;
  root: string;
  shareBps: number;
  nullifierHex: string;
  pkHex: string;
  signatureHex: string;
  proof: { a: string; b: string; c: string };
};
type Config = {
  token: string;
  root_sealed: boolean;
  beneficiary_root: Uint8Array;
  claimed_bps: number;
  unlocked_snapshot_balance: bigint;
  remaining_snapshot?: bigint;
};

const rpc = new Server('https://soroban-testnet.stellar.org', { timeout: 15000 });
const xlm = Asset.native().contractId(Networks.TESTNET);
const track = 'aeon-vault-stable';
const registries = new Set([
  currentDeployment.contracts.aeonRegistry,
  previousDeployment.contracts.aeonRegistry,
  'CBE2HU3NRR2VDDB64OUTE7TFSF3TZYX4KDNSLNV3D7Y7F3F377CVCVUP',
]);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const val = xdr.ScVal;
const address = (id: string) => new Address(id).toScVal();
function bytes(hex: string, size: number) {
  if (hex.length !== size * 2 || !/^[0-9a-f]+$/.test(hex)) throw Error('Invalid AEON card data.');
  return val.scvBytes(Buffer.from(hex, 'hex'));
}
function struct(fields: Record<string, xdr.ScVal>) {
  return val.scvMap(
    Object.keys(fields)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: val.scvSymbol(k), val: fields[k] })),
  );
}
function verificationKey() {
  const limb = (n: string) => BigInt(n).toString(16).padStart(64, '0');
  const g1 = (p: string[]) => bytes(limb(p[0]) + limb(p[1]), 64);
  const g2 = (p: string[][]) => bytes([p[0][1], p[0][0], p[1][1], p[1][0]].map(limb).join(''), 128);
  return struct({
    alpha_g1: g1(vk.vk_alpha_1),
    beta_g2: g2(vk.vk_beta_2),
    delta_g2: g2(vk.vk_delta_2),
    gamma_g2: g2(vk.vk_gamma_2),
    ic: val.scvVec(vk.IC.map(g1)),
  });
}
function claimArgs(c: Claim, recipient: string) {
  return [
    address(recipient),
    val.scvU32(c.shareBps),
    bytes(c.nullifierHex, 32),
    bytes(c.pkHex, 1952),
    bytes(c.signatureHex, 3309),
    struct({ a: bytes(c.proof.a, 64), b: bytes(c.proof.b, 128), c: bytes(c.proof.c, 64) }),
  ];
}
async function read<T>(fn: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await fn();
    } catch (e) {
      const err = e as { code?: number; response?: { status?: number }; message?: string };
      if (
        n === 3 ||
        !(
          err.code === -32004 ||
          [429, 502, 503, 504].includes(err.response?.status ?? 0) ||
          /network|timeout|failed to fetch|load failed/i.test(err.message ?? '')
        )
      )
        throw Error(
          'Stellar Testnet unavailable. Check the connection, account and vault, then retry.',
        );
      await wait(400 * 2 ** n);
    }
  }
}
async function simulate(account: Account, id: string, method: string, args: xdr.ScVal[] = []) {
  const tx = new TransactionBuilder(new Account(account.accountId(), account.sequenceNumber()), {
    fee: '1000000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(id).call(method, ...args))
    .setTimeout(120)
    .build();
  const sim = await read(() => rpc.simulateTransaction(tx));
  if (Api.isSimulationError(sim)) {
    if (sim.error.includes('Error(Contract, #9)'))
      throw Error('This card has already been claimed.');
    if (sim.error.includes('Error(Contract, #7)'))
      throw Error('The vault is still locked. Check the clock again.');
    throw Error(
      'Stellar rejected the ' + method + ' simulation. Check the current plan and Testnet balance.',
    );
  }
  if (Api.isSimulationRestore(sim))
    throw Error('Archived Testnet state requires restoration before this operation.');
  if (!sim.result) throw Error('No result from Stellar Testnet.');
  return { tx, sim, value: scValToNative(sim.result.retval) };
}

export { rpc, track, xlm, bytes, address, read, simulate, verificationKey, struct };

export async function registryFor(vault: string) {
  if (!StrKey.isValidContract(vault)) throw Error('Enter a valid vault address.');
  const { executable } = await read(() => rpc.getContractInstance(vault));
  if (
    executable.type === 'contractExecutableExternalRef' &&
    executable.externalRef.tag.toStringStrict() === track
  ) {
    const owner = Address.fromScAddress(executable.externalRef.executableOwner).toString();
    if (registries.has(owner)) return owner;
  }
  throw Error('This vault is outside the supported AEON Testnet registries.');
}

export async function inspect(c: Claim, recipient: string) {
  if (!StrKey.isValidEd25519PublicKey(recipient))
    throw Error('Choose an active Stellar Testnet G address.');
  if (
    !StrKey.isValidContract(c.vault) ||
    !Number.isInteger(c.shareBps) ||
    c.shareBps <= 0 ||
    c.shareBps > 10000
  )
    throw Error('Invalid vault or share.');
  const [account] = await Promise.all([
    read(() => rpc.getAccount(recipient)),
    registryFor(c.vault),
  ]);
  const query = async (method: string, args: xdr.ScVal[] = []) =>
    (await simulate(account, c.vault, method, args)).value;
  const [cfg, seconds, spent, balance]: [Config, bigint, boolean, bigint] = await Promise.all([
    query('get_config'),
    query('seconds_until_unlock'),
    query('is_nullifier_spent', [bytes(c.nullifierHex, 32)]),
    query('total_estate_value'),
  ]);
  if (
    cfg.token !== xlm ||
    !cfg.root_sealed ||
    Buffer.from(cfg.beneficiary_root).toString('hex') !== c.root
  )
    throw Error('This card does not match the current Testnet plan.');
  const remaining = Number(seconds);
  if (spent) return { remaining, amount: '0', spent: true };
  const total = cfg.claimed_bps + c.shareBps;
  if (total > 10000 || (!cfg.claimed_bps && balance < 10000n))
    throw Error('Share unavailable. Check the vault balance.');
  const base = cfg.claimed_bps ? cfg.unlocked_snapshot_balance : balance;
  let expected = (base * BigInt(c.shareBps)) / 10000n;
  if (cfg.claimed_bps && total === 10000) {
    expected = 'remaining_snapshot' in cfg ? (cfg.remaining_snapshot ?? expected) : balance;
  }
  if (expected <= 0n || expected > balance) throw Error('No payable share available.');
  if (!remaining && (await query('claim_estate', claimArgs(c, recipient))) !== expected)
    throw Error('The payment changed. Check your card again.');
  return { remaining, amount: formatXlm(expected), spent: false };
}

type ExternalSigner = { address: string; sign: (transaction: Transaction) => Promise<Transaction> };
export function wallet(external?: ExternalSigner) {
  const signer = external ? null : Keypair.random();
  const id = external?.address ?? signer!.publicKey();
  let funding: Promise<void> | undefined;
  let busy = false;
  let pending: { key: string; hash: string } | undefined;
  type Receipt = { hash: string; value: unknown };
  const completed = new Map<string, Receipt>();
  async function send(
    key: string,
    destination: string,
    method: string,
    args: xdr.ScVal[],
    expected?: string,
  ): Promise<Receipt> {
    const saved = completed.get(key);
    if (saved) return saved;
    if (busy) throw Error('Wait for the open transaction to finish.');
    if (pending && pending.key !== key)
      throw Error('Check the pending Testnet transaction ' + pending.hash);
    busy = true;
    try {
      if (!pending) {
        const account = await read(() => rpc.getAccount(id));
        const { tx, sim, value } = await simulate(account, destination, method, args);
        if (expected !== undefined && formatXlm(value) !== expected)
          throw Error('The quote changed. Check the card again.');
        const prepared = assembleTransaction(tx, sim).build();
        if (signer) prepared.sign(signer);
        const signed = external ? await external.sign(prepared) : prepared;
        pending = { key, hash: Buffer.from(prepared.hash()).toString('hex') };
        const result = await rpc.sendTransaction(signed).catch(() => null);
        if (result?.status === 'ERROR' || result?.status === 'TRY_AGAIN_LATER') {
          pending = undefined;
          throw Error('Testnet rejected the transaction. Check the ledger before retrying.');
        }
      }
      // A dropped acknowledgement can follow settlement. Resume by hash, never by rebroadcasting.
      const hash = pending.hash;
      const until = Date.now() + 60000;
      while (Date.now() < until) {
        await wait(1200);
        const receipt = await rpc.getTransaction(hash).catch(() => null);
        if (!receipt || receipt.status === 'NOT_FOUND' || receipt.txHash !== hash) continue;
        if (receipt.status === 'FAILED') {
          pending = undefined;
          throw Error('Stellar transaction failed. Check ' + hash);
        }
        const paid = {
          hash,
          value: receipt.returnValue ? scValToNative(receipt.returnValue) : undefined,
        };
        completed.set(key, paid);
        pending = undefined;
        return paid;
      }
      throw Error('Confirmation pending. Check Testnet transaction ' + hash);
    } finally {
      busy = false;
    }
  }
  async function fund() {
    if (external) {
      await read(() => rpc.getAccount(id));
      return;
    }
    if (!funding)
      funding = (async () => {
        const result = await fetch('https://friendbot.stellar.org/?addr=' + id, {
          signal: AbortSignal.timeout(45000),
        });
        if (!result.ok && !(await result.text()).includes('createAccountAlreadyExist'))
          throw Error('Friendbot could not fund this disposable account. Try again later.');
        await read(() => rpc.getAccount(id));
      })().catch((e) => {
        funding = undefined;
        throw e;
      });
    return funding;
  }
  return {
    address: id,
    fund,
    async manage(destination: string, method: string, args: xdr.ScVal[] = []) {
      const key = [destination, method, ...args.map((arg) => arg.toXDR('base64'))].join(':');
      const receipt = await send(key, destination, method, args);
      completed.delete(key);
      return { hash: receipt.hash };
    },
    async create(seconds: number) {
      if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 31536000)
        throw Error('Invalid waiting period.');
      const { hash, value } = await send('create', currentDeployment.contracts.aeonRegistry, 'deploy_vault', [
        val.scvBytes(Buffer.from(crypto.getRandomValues(new Uint8Array(32)))),
        val.scvString(track),
        address(id),
        address(xlm),
        nativeToScVal(BigInt(seconds), { type: 'u64' }),
        verificationKey(),
        val.scvVoid(),
      ]);
      if (typeof value !== 'string' || !StrKey.isValidContract(value))
        throw Error('Check the deployment receipt ' + hash);
      return { vault: value, hash };
    },
    async deposit(vault: string) {
      if (completed.get('create')?.value !== vault) throw Error('Use this session’s new vault.');
      return (
        await send('deposit', vault, 'deposit', [
          address(id),
          nativeToScVal(100000000n, { type: 'i128' }),
        ])
      ).hash;
    },
    async seal(vault: string, root: string) {
      if (completed.get('create')?.value !== vault || !completed.has('deposit'))
        throw Error('Fund this session’s vault first.');
      return (await send('seal:' + root, vault, 'seal_beneficiaries', [bytes(root, 32)])).hash;
    },
    async claim(c: Claim, recipient: string, reviewedAmount?: string) {
      const key = 'claim:' + c.vault + ':' + c.nullifierHex + ':' + recipient;
      if (completed.has(key)) throw Error('This card has already been claimed.');
      let expected: string | undefined;
      if (pending?.key !== key) {
        const quote = await inspect(c, recipient);
        if (quote.spent) throw Error('This card has already been claimed.');
        if (quote.remaining > 0) throw Error('The vault is still locked.');
        if (reviewedAmount !== undefined && reviewedAmount !== quote.amount)
          throw Error('The payout changed. Review the new amount before claiming.');
        expected = quote.amount;
      }
      const { hash, value } = await send(
        key,
        c.vault,
        'claim_estate',
        claimArgs(c, recipient),
        expected,
      );
      if (typeof value !== 'bigint' || value <= 0n)
        throw Error('Check the payment receipt ' + hash);
      return { hash, amount: formatXlm(value) };
    },
  };
}
