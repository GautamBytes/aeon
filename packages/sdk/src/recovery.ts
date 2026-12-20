import { Address, Asset, Keypair, Networks, StrKey, rpc, xdr } from '@stellar/stellar-sdk';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  type CompactQrSeal,
  expandCompactQrSeal,
  loadEncodedVk,
  proveHeirClaim,
  signClaimWithSeal,
  verifyClaimSignatureLocal,
  TESTNET_RPC_URL,
  retryRpcRead,
  addressScVal,
  buildCanonicalClaimMessage,
  bytesScVal,
  fundFriendbot,
  invokeContract,
  proofToScVal,
  simulateGroth16VerifyOnChain,
  simulateRead,
  u32ScVal,
} from './index.ts';

export class RecoveryError extends Error {}
const artifacts = fileURLToPath(new URL('../../../circuits/artifacts/', import.meta.url));
const baseline = 'CAXU54DTQFHXFGKIUQ2BRXASRGPGKGNCJOVGBZPY7CYC4MTYBDKMVV4A';

export function parseCard(text: string): CompactQrSeal & { vault: string } {
  try {
    if (text.length > 3500) throw new Error();
    const card = JSON.parse(text);
    const decimal = (v: unknown) => typeof v === 'string' && /^(0|[1-9][0-9]{0,76})$/.test(v);
    if (
      card?.v === 'AEON-SEAL-V1' &&
      StrKey.isValidContract(card.vault) &&
      !('seedHex' in card) &&
      typeof card.s === 'string' &&
      /^[a-f0-9]{64}$/.test(card.s) &&
      typeof card.r === 'string' &&
      /^[a-f0-9]{64}$/.test(card.r) &&
      Number.isInteger(card.i) &&
      card.i >= 0 &&
      card.i < 16 &&
      Number.isInteger(card.b) &&
      card.b > 0 &&
      card.b <= 10000 &&
      decimal(card.c) &&
      BigInt(card.c) < 1n << 248n &&
      Array.isArray(card.pe) &&
      card.pe.length === 4 &&
      card.pe.every(decimal) &&
      Array.isArray(card.pi) &&
      card.pi.length === 4 &&
      card.pi.every((v: unknown, n: number) => v === ((card.i >> n) & 1))
    )
      return card;
  } catch {
    /* Never echo the parser's excerpt from a private credential. */
  }
  throw new RecoveryError('Expected an original AEON Testnet card with a vault address.');
}

export function preview(balance: bigint, snapshot: bigint, claimed: number, bps: number, reserve?: bigint | null) {
  if (claimed + bps > 10000)
    throw new RecoveryError('This share exceeds the remaining allocation.');
  const base = claimed === 0 ? balance : snapshot;
  const floor = (base * BigInt(bps)) / 10000n;
  const amount = claimed && claimed + bps === 10000 && reserve !== null ? reserve ?? balance : floor;
  if (amount > balance) throw new RecoveryError('Vault balance is below its obligation. Refresh the quote.');
  if (amount <= 0n)
    throw new RecoveryError('Zero payout. Do not claim. Ask the owner to check funding.');
  return amount;
}

type Config = {
  root_sealed: boolean;
  beneficiary_root: Uint8Array;
  claimed_bps: number;
  unlocked_snapshot_balance: bigint;
  remaining_snapshot?: bigint;
  token: string;
};

export async function recover(text: string, recipient: string, submit = false) {
  if (!StrKey.isValidEd25519PublicKey(recipient))
    throw new RecoveryError('Use an active Stellar Testnet G address.');
  const card = parseCard(text);
  const { vault } = card;
  const deployment = JSON.parse(
    readFileSync(new URL('../../../deployments/testnet-latest.json', import.meta.url), 'utf8'),
  );
  const server = new rpc.Server(TESTNET_RPC_URL);
  const { executable } = await retryRpcRead(() => server.getContractInstance(vault));
  if (
    executable.type !== 'contractExecutableExternalRef' ||
    ![baseline, 'CBE2HU3NRR2VDDB64OUTE7TFSF3TZYX4KDNSLNV3D7Y7F3F377CVCVUP', deployment.contracts.aeonRegistry].includes(
      Address.fromScAddress(executable.externalRef.executableOwner).toString(),
    ) ||
    executable.externalRef.tag.toStringStrict() !== 'aeon-vault-stable'
  ) {
    throw new RecoveryError('Card points outside the supported AEON Testnet registries.');
  }

  const seal = await expandCompactQrSeal(card);
  const [cfg, balance, remaining, spent, ttl, latest] = await Promise.all([
    simulateRead<Config>(server, recipient, vault, 'get_config'),
    simulateRead<bigint>(server, recipient, vault, 'total_estate_value'),
    simulateRead<bigint>(server, recipient, vault, 'seconds_until_unlock'),
    simulateRead<boolean>(server, recipient, vault, 'is_nullifier_spent', [
      bytesScVal(seal.nullifierHex),
    ]),
    retryRpcRead(() => server.getContractData(vault, xdr.ScVal.scvLedgerKeyContractInstance())),
    server.getLatestLedger(),
  ]);
  if (cfg.token !== Asset.native().contractId(Networks.TESTNET))
    throw new RecoveryError('Only native Testnet XLM is supported.');
  if (!cfg.root_sealed || Buffer.from(cfg.beneficiary_root).toString('hex') !== card.r)
    throw new RecoveryError('Card does not match the currently sealed plan.');
  if (spent) throw new RecoveryError('This share was already claimed.');
  if (cfg.claimed_bps === 0 && balance < 10000n) {
    throw new RecoveryError('First claim requires at least 0.001 test XLM in the vault. Contact the owner.');
  }
  const estimate = preview(balance, cfg.unlocked_snapshot_balance, cfg.claimed_bps, card.b,
    'remaining_snapshot' in cfg ? cfg.remaining_snapshot ?? null : undefined);
  const { proof, publicInputsHex } = await proveHeirClaim(seal, artifacts);
  if (
    publicInputsHex[0] !== card.r ||
    publicInputsHex[1] !== seal.nullifierHex ||
    !(await simulateGroth16VerifyOnChain(
      server,
      recipient,
      deployment.contracts.groth16Verifier,
      loadEncodedVk(artifacts),
      proof,
      publicInputsHex,
    ))
  ) {
    throw new RecoveryError('Card membership could not be verified.');
  }
  const message = buildCanonicalClaimMessage(vault, recipient, seal.nullifierHex, card.b);
  const signature = signClaimWithSeal(seal, message);
  if (!verifyClaimSignatureLocal(seal.pkHex, message, signature))
    throw new RecoveryError('Local signature check failed.');
  const report = {
    network: 'testnet',
    vault,
    recipient,
    shareBps: card.b,
    estimatedStroops: estimate.toString(),
    remainingSeconds: Number(remaining),
    instanceLiveUntil: ttl.liveUntilLedgerSeq,
    ledger: latest.sequence,
    membershipVerified: true,
    localSignatureVerified: true,
  };
  if (!submit) return { ...report, status: remaining > 0n ? 'waiting' : 'ready', submitted: false };
  if (remaining > 0n)
    throw new RecoveryError('Check-in interval still active. Rehearse again after unlock.');
  const args = [
    addressScVal(recipient),
    u32ScVal(card.b),
    bytesScVal(seal.nullifierHex),
    bytesScVal(seal.pkHex),
    bytesScVal(signature),
    proofToScVal(proof),
  ];
  const simulated = await simulateRead<bigint>(server, recipient, vault, 'claim_estate', args);
  if (simulated <= 0n || simulated !== estimate)
    throw new RecoveryError('Payout changed. Check the vault before proceeding.');
  const payer = Keypair.random();
  await fundFriendbot(payer.publicKey());
  const tx = await invokeContract<bigint>(server, payer, vault, 'claim_estate', args);
  if (tx.returnValue <= 0n)
    throw new RecoveryError('No positive payout. Inspect Testnet history before retrying.');
  return {
    ...report,
    status: 'paid',
    submitted: true,
    hash: tx.hash,
    paidStroops: tx.returnValue.toString(),
  };
}
