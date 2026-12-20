import { createHash } from 'node:crypto';
import {
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  type Transaction,
  nativeToScVal,
  rpc as SorobanRpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import type { EncodedProof, EncodedVk } from './crypto.ts';

export const TESTNET_RPC_URL = 'https://soroban-testnet.stellar.org';
export const TESTNET_FRIENDBOT_URL = 'https://friendbot.stellar.org';
export const TESTNET_PASSPHRASE = Networks.TESTNET;

export function bytesScVal(hexOrBytes: string | Uint8Array): xdr.ScVal {
  const buf =
    typeof hexOrBytes === 'string'
      ? Buffer.from(hexOrBytes.replace(/^0x/, ''), 'hex')
      : Buffer.from(hexOrBytes);
  return xdr.ScVal.scvBytes(buf);
}

export function optionAddressScVal(addr: string | null): xdr.ScVal {
  return addr ? new Address(addr).toScVal() : xdr.ScVal.scvVoid();
}

export function optionBytesScVal(hex: string | null): xdr.ScVal {
  return hex ? bytesScVal(hex) : xdr.ScVal.scvVoid();
}

/**
 * Converts `EncodedVk` into the exact Soroban `VerificationKey` ScVal map
 * (fields sorted alphabetically per Soroban struct ScMap convention).
 */
export function vkToScVal(vk: EncodedVk): xdr.ScVal {
  const icVec = xdr.ScVal.scvVec(vk.ic.map((pt) => bytesScVal(pt)));
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('alpha_g1'),
      val: bytesScVal(vk.alpha_g1),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('beta_g2'),
      val: bytesScVal(vk.beta_g2),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('delta_g2'),
      val: bytesScVal(vk.delta_g2),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('gamma_g2'),
      val: bytesScVal(vk.gamma_g2),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('ic'),
      val: icVec,
    }),
  ]);
}

/**
 * Converts `EncodedProof` into the exact Soroban `Groth16Proof` ScVal map.
 */
export function proofToScVal(proof: EncodedProof): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('a'),
      val: bytesScVal(proof.a),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('b'),
      val: bytesScVal(proof.b),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol('c'),
      val: bytesScVal(proof.c),
    }),
  ]);
}

export function addressScVal(addr: string): xdr.ScVal {
  return new Address(addr).toScVal();
}

export function u32ScVal(n: number): xdr.ScVal {
  return xdr.ScVal.scvU32(n);
}

export function u64ScVal(n: number | bigint): xdr.ScVal {
  return nativeToScVal(BigInt(n), { type: 'u64' });
}

export function i128ScVal(n: number | bigint): xdr.ScVal {
  return nativeToScVal(BigInt(n), { type: 'i128' });
}

export function stringScVal(s: string): xdr.ScVal {
  return xdr.ScVal.scvString(s);
}

/**
 * Builds the exact byte-for-byte canonical `claim_message` verified by Soroban `AeonVault::claim_estate`:
 * `b"AEON_CLAIM_V1:" || vault.to_xdr() || b":" || recipient.to_xdr() || b":" || nullifier(32B) || b":" || u32_be(shareBps)`.
 */
export function buildCanonicalClaimMessage(
  vaultContractId: string,
  recipientAddress: string,
  nullifierHex: string,
  shareBps: number,
): Uint8Array {
  const prefix = Buffer.from('AEON_CLAIM_V1:', 'utf8');
  const colon = Buffer.from(':', 'utf8');
  const vaultXdr = new Address(vaultContractId).toScVal().toXDR();
  const recipientXdr = new Address(recipientAddress).toScVal().toXDR();
  const nullifierBuf = Buffer.from(nullifierHex.replace(/^0x/, ''), 'hex');
  if (nullifierBuf.length !== 32) {
    throw new Error(`nullifierHex must decode to 32 bytes (got ${nullifierBuf.length})`);
  }
  const bpsBuf = Buffer.alloc(4);
  bpsBuf.writeUInt32BE(shareBps, 0);

  return Uint8Array.from(
    Buffer.concat([prefix, vaultXdr, colon, recipientXdr, colon, nullifierBuf, colon, bpsBuf]),
  );
}

/**
 * Builds the exact 32-byte SHA-256 `heartbeat_digest` verified by Soroban `AeonVault::heartbeat_passkey`:
 * `sha256(b"AEON_HEARTBEAT_V1:" || vault.to_xdr() || b":" || u64_be(nonce))`.
 */
export function buildCanonicalHeartbeatDigest(
  vaultContractId: string,
  nonce: number | bigint,
): Uint8Array {
  const prefix = Buffer.from('AEON_HEARTBEAT_V1:', 'utf8');
  const colon = Buffer.from(':', 'utf8');
  const vaultXdr = new Address(vaultContractId).toScVal().toXDR();
  const nonceBuf = Buffer.alloc(8);
  nonceBuf.writeBigUInt64BE(BigInt(nonce), 0);
  const msg = Buffer.concat([prefix, vaultXdr, colon, nonceBuf]);
  return Uint8Array.from(createHash('sha256').update(msg).digest());
}

/**
 * Verifies a freshly generated BN254 Groth16 proof directly against the deployed
 * standalone `Groth16Verifier` contract on Stellar Protocol 30 Testnet via read-only RPC simulation.
 */
export async function simulateGroth16VerifyOnChain(
  server: SorobanRpc.Server,
  sourcePublicKey: string,
  verifierContractId: string,
  vk: EncodedVk,
  proof: EncodedProof,
  publicInputsHex: string[],
  networkPassphrase = TESTNET_PASSPHRASE,
): Promise<boolean> {
  // Soroban Bn254Fr wraps U256 on the ScVal wire format
  const pubInputsVec = xdr.ScVal.scvVec(
    publicInputsHex.map((h) => nativeToScVal(BigInt('0x' + h.replace(/^0x/, '')), { type: 'u256' })),
  );
  return simulateRead<boolean>(
    server,
    sourcePublicKey,
    verifierContractId,
    'verify',
    [vkToScVal(vk), proofToScVal(proof), pubInputsVec],
    networkPassphrase,
  );
}

export async function fundFriendbot(publicKey: string): Promise<void> {
  const res = await fetch(`${TESTNET_FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const body = await res.text();
    if (!body.includes('createAccountAlreadyExist')) {
      throw new Error(`Friendbot failed (${res.status}): ${body}`);
    }
  }
}

export interface TxExecutionResult<T = unknown> {
  hash: string;
  ledger: number;
  returnValue: T;
  closeTimeMs: number | null;
  feeCharged: string;
  cpuInstructions: string | null;
  memoryBytes: string | null;
}

/**
 * Reads Protocol 30 CAP-88 off-chain `closeTimeMs` from ledger header XDR when available,
 * honestly falling back to `closeTime * 1000` if the ledger header uses legacy v0 closeTime.
 */
export async function readProtocol30CloseTimeMs(
  server: SorobanRpc.Server,
  ledgerSeq: number,
): Promise<number | null> {
  try {
    const res = await retryRpcRead(() => server.getLedgers({ startLedger: ledgerSeq, pagination: { limit: 1 } }));
    const entry = res.ledgers?.[0];
    if (!entry) return null;
    if (entry.headerXdr) {
      const hdr =
        typeof entry.headerXdr === 'string'
          ? xdr.LedgerHeaderHistoryEntry.fromXDR(entry.headerXdr, 'base64')
          : entry.headerXdr;
      const sv = hdr.header.scpValue;
      const ext = sv.ext as unknown as {
        value?: () => { closeTimeMs?: () => bigint; closeTimeMsValue?: bigint };
      };
      if (ext && typeof ext.value === 'function') {
        const inner = ext.value();
        if (inner && typeof inner.closeTimeMs === 'function') {
          return Number(inner.closeTimeMs());
        }
      }
      const ct = sv.closeTime as unknown as { toBigInt?: () => bigint };
      return typeof ct?.toBigInt === 'function' ? Number(ct.toBigInt()) * 1000 : Number(ct) * 1000;
    }
    return entry.ledgerCloseTime ? Number(entry.ledgerCloseTime) * 1000 : null;
  } catch {
    return null;
  }
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function transientRpcError(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const { code, message, response, cause } = error as {
    code?: string | number;
    message?: string;
    response?: { status?: number };
    cause?: { code?: string };
  };
  return (
    (code === -32004 && /preflight queue full/i.test(message ?? '')) ||
    [429, 502, 503, 504].includes(response?.status ?? 0) ||
    ['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'EAI_AGAIN'].includes(String(cause?.code ?? code))
  );
}

export async function retryRpcRead<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (attempt >= 3 || !transientRpcError(error)) throw error;
      await delay(400 * 2 ** attempt + Math.random() * 200);
    }
  }
}

export class PendingTransactionError extends Error {
  readonly hash: string;
  constructor(hash: string) {
    super(`Confirmation pending. Check Testnet transaction ${hash} before retrying.`);
    this.hash = hash;
  }
}

type Receipt = SorobanRpc.Api.GetSuccessfulTransactionResponse;
const inFlight = new WeakMap<SorobanRpc.Server, Map<string, Promise<Receipt>>>();

export function submitAndConfirm(server: SorobanRpc.Server, tx: Transaction): Promise<Receipt> {
  const hash = Buffer.from(tx.hash()).toString('hex');
  const pending = inFlight.get(server) ?? new Map<string, Promise<Receipt>>();
  const existing = pending.get(hash);
  if (existing) return existing;
  inFlight.set(server, pending);
  const result = broadcastOnce(server, tx, hash).finally(() => pending.delete(hash));
  pending.set(hash, result);
  return result;
}

async function within<T>(response: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), ms);
    });
    return await Promise.race([response, timeout]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function broadcastOnce(server: SorobanRpc.Server, tx: Transaction, hash: string) {
  // A lost response can still mean a confirmed payment. Only poll the locally signed hash.
  const deadline = Date.now() + 60_000;
  const sent = await within(server.sendTransaction(tx), 12_000);
  if (sent?.status === 'ERROR' || sent?.status === 'TRY_AGAIN_LATER')
    throw new Error(`Testnet rejected transaction ${hash} (${sent.status}).`);

  for (let i = 0; i < 40; i++) {
    await delay(1500);
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const receipt = await within(server.getTransaction(hash), Math.min(remaining, 10_000));
    if (!receipt || receipt.status === 'NOT_FOUND') continue;
    if (receipt.txHash !== hash) throw new PendingTransactionError(hash);
    if (receipt.status === 'FAILED') throw new Error(`Transaction FAILED (hash=${hash})`);
    return receipt;
  }
  throw new PendingTransactionError(hash);
}

export async function simulateRead<T = unknown>(
  server: SorobanRpc.Server,
  sourcePublicKey: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
  networkPassphrase = TESTNET_PASSPHRASE,
): Promise<T> {
  const account = await retryRpcRead(() => server.getAccount(sourcePublicKey));
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(account, {
    fee: '100000',
    networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await retryRpcRead(() => server.simulateTransaction(tx));
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed for ${method}: ${sim.error}`);
  }
  if (!sim.result) {
    return undefined as T;
  }
  return scValToNative(sim.result.retval) as T;
}

export async function invokeContract<T = unknown>(
  server: SorobanRpc.Server,
  signer: Keypair,
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
  networkPassphrase = TESTNET_PASSPHRASE,
): Promise<TxExecutionResult<T>> {
  const account = await retryRpcRead(() => server.getAccount(signer.publicKey()));
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();

  const sim = await retryRpcRead(() => server.simulateTransaction(tx));
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation error on ${method}: ${sim.error}`);
  }

  let cpuInstructions: string | null = null;
  let memoryBytes: string | null = null;
  const simAny = sim as unknown as {
    transactionData?: { resources?: () => { instructions?: () => number } };
    cost?: { cpuInsns?: string; memBytes?: string };
  };
  if (simAny.cost?.cpuInsns) cpuInstructions = String(simAny.cost.cpuInsns);
  if (simAny.cost?.memBytes) memoryBytes = String(simAny.cost.memBytes);

  const prepared = SorobanRpc.assembleTransaction(tx, sim).build();
  prepared.sign(signer);

  const status = await submitAndConfirm(server, prepared);
  return {
    hash: status.txHash,
    ledger: status.ledger,
    returnValue: (status.returnValue ? scValToNative(status.returnValue) : undefined) as T,
    closeTimeMs: await readProtocol30CloseTimeMs(server, status.ledger),
    feeCharged: status.resultXdr ? String(status.resultXdr.feeCharged) : '0',
    cpuInstructions,
    memoryBytes,
  };
}

export async function uploadWasm(
  server: SorobanRpc.Server,
  signer: Keypair,
  wasmBytes: Buffer,
  networkPassphrase = TESTNET_PASSPHRASE,
): Promise<{ hash: string; wasmHashHex: string; ledger: number }> {
  const account = await retryRpcRead(() => server.getAccount(signer.publicKey()));
  const tx = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase,
  })
    .addOperation(Operation.uploadContractWasm({ wasm: wasmBytes }))
    .setTimeout(120)
    .build();

  const prepared = await retryRpcRead(() => server.prepareTransaction(tx));
  prepared.sign(signer);

  const status = await submitAndConfirm(server, prepared);
  const ret = status.returnValue ? (scValToNative(status.returnValue) as Buffer) : null;
  return {
    hash: status.txHash,
    wasmHashHex: ret ? Buffer.from(ret).toString('hex') : '',
    ledger: status.ledger,
  };
}
