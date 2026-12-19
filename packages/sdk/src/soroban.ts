import { createHash } from 'node:crypto';
import {
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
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
    const res = await server.getLedgers({ startLedger: ledgerSeq, pagination: { limit: 1 } });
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

export async function simulateRead<T = unknown>(
  server: SorobanRpc.Server,
  sourcePublicKey: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[] = [],
  networkPassphrase = TESTNET_PASSPHRASE,
): Promise<T> {
  const account = await server.getAccount(sourcePublicKey);
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(account, {
    fee: '100000',
    networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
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
  const account = await server.getAccount(signer.publicKey());
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();

  const sim = await server.simulateTransaction(tx);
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

  const sent = await server.sendTransaction(prepared);
  if (sent.status === 'ERROR') {
    throw new Error(`sendTransaction ERROR on ${method}: ${JSON.stringify(sent.errorResult)}`);
  }

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await server.getTransaction(sent.hash);
    if (status.status === SorobanRpc.Api.GetTransactionStatus.SUCCESS) {
      const returnValue = status.returnValue
        ? (scValToNative(status.returnValue) as T)
        : (undefined as T);
      const closeTimeMs = await readProtocol30CloseTimeMs(server, status.ledger);
      return {
        hash: sent.hash,
        ledger: status.ledger,
        returnValue,
        closeTimeMs,
        feeCharged: status.resultXdr ? String(status.resultXdr.feeCharged) : '0',
        cpuInstructions,
        memoryBytes,
      };
    }
    if (status.status === SorobanRpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`Transaction FAILED on ${method} (hash=${sent.hash})`);
    }
  }
  throw new Error(`Timed out waiting for transaction ${sent.hash} on ${method}`);
}

export async function uploadWasm(
  server: SorobanRpc.Server,
  signer: Keypair,
  wasmBytes: Buffer,
  networkPassphrase = TESTNET_PASSPHRASE,
): Promise<{ hash: string; wasmHashHex: string; ledger: number }> {
  const account = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase,
  })
    .addOperation(Operation.uploadContractWasm({ wasm: wasmBytes }))
    .setTimeout(120)
    .build();

  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signer);

  const sent = await server.sendTransaction(prepared);
  if (sent.status === 'ERROR') {
    throw new Error(`uploadWasm ERROR: ${JSON.stringify(sent.errorResult)}`);
  }

  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await server.getTransaction(sent.hash);
    if (status.status === SorobanRpc.Api.GetTransactionStatus.SUCCESS) {
      const ret = status.returnValue ? (scValToNative(status.returnValue) as Buffer) : null;
      return {
        hash: sent.hash,
        wasmHashHex: ret ? Buffer.from(ret).toString('hex') : '',
        ledger: status.ledger,
      };
    }
    if (status.status === SorobanRpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`uploadWasm FAILED (hash=${sent.hash})`);
    }
  }
  throw new Error(`Timed out waiting for uploadWasm ${sent.hash}`);
}
