import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk/base';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { Buffer } from 'buffer';
import QRCode from 'qrcode';
import deployment from '../../../deployments/testnet-latest.json';
import { rpc, read, simulate, bytes, struct, verificationKey } from '../portable/chain';
import { makeEnvelopes, sampleKeys, proveDetailed } from '../portable/proof';

const ids = deployment.contracts;
const source = () => read(() => rpc.getAccount(deployment.accounts.owner));

export async function snapshot() {
  try {
    const account = await source();
    const get = async (id: string, method: string, args: xdr.ScVal[] = []) =>
      (await simulate(account, id, method, args)).value;
    const [version, cfg, count, aliceSpent, position] = await Promise.all([
      get(ids.aeonVault, 'version'),
      get(ids.aeonVault, 'get_config'),
      get(ids.aeonRegistry, 'vault_count'),
      get(ids.aeonVault, 'is_nullifier_spent', [bytes(deployment.demoSeals[0].nullifierHex, 32)]),
      get(ids.aeonYieldPool, 'position_balance', [new Address(ids.aeonVault).toScVal()]),
    ]);
    const liveOnChain = {
      liveCheckedAt: new Date().toISOString(),
      version,
      vaultCount: Number(count),
      rootSealed: Boolean(cfg.root_sealed),
      estateUnlocked: Boolean(cfg.estate_unlocked),
      claimedBps: cfg.claimed_bps,
      guardianDelaySecs: cfg.guardian_delay_secs == null ? null : Number(cfg.guardian_delay_secs),
      inactivitySecs: Number(cfg.inactivity_secs),
      heartbeatNonce: Number(cfg.heartbeat_nonce),
      aliceNullifierSpent: aliceSpent,
      yieldPositionBalance: String(position),
    };
    return Response.json({ deployment, liveOnChain });
  } catch {
    return Response.json({ deployment, liveOnChain: null });
  }
}

export async function generate(heirs: { label: string; shareBps: number }[]) {
  const items = await makeEnvelopes(ids.aeonVault, heirs);
  const seals = await Promise.all(
    items.map(async (card) => {
      const { vault: _, ...compact } = card;
      const compactQrJson = JSON.stringify(compact);
      const qrSvg = await QRCode.toString(compactQrJson, {
        type: 'svg',
        errorCorrectionLevel: 'M',
        margin: 4,
      });
      return {
        ...(await sampleKeys(card)),
        version: card.v,
        label: card.l,
        leafIndex: card.i,
        shareBps: card.b,
        seedHex: card.s,
        claimSalt: card.c,
        merkleRootHex: card.r,
        pathElements: card.pe,
        pathIndices: card.pi,
        qrSvg,
        qrBytes: Buffer.byteLength(compactQrJson),
        compactQrJson,
      };
    }),
  );
  return Response.json({ merkleRootHex: items[0].r, totalBps: 10000, seals });
}

export async function prove(
  input: unknown,
  recipient: string,
  tamperSigBit: boolean,
  verifyOnTestnet: boolean,
) {
  if (!input || typeof input !== 'object' || 'vault' in input)
    throw Error('Use a disposable lab sample only.');
  const seal = input as Record<string, unknown>;
  const expandedFromCompactQr = !('pkHex' in seal);
  const compact = expandedFromCompactQr
    ? seal
    : {
        v: seal.version,
        l: seal.label,
        i: seal.leafIndex,
        b: seal.shareBps,
        s: seal.seedHex,
        c: seal.claimSalt,
        r: seal.merkleRootHex,
        pe: seal.pathElements,
        pi: seal.pathIndices,
      };
  await import('./resources').then((m) => m.loadProof());
  const result = await proveDetailed(
    JSON.stringify({ ...compact, vault: ids.aeonVault }),
    recipient,
  );
  const {
    claim,
    proveMs,
    signMs,
    signature,
    message,
    options,
    publicKey,
    publicInputsHex,
    publicSignals,
  } = result;
  if (
    !expandedFromCompactQr &&
    (seal.pkHex !== claim.pkHex || seal.nullifierHex !== claim.nullifierHex)
  )
    throw Error('Sample does not match the signing key or proof.');
  if (tamperSigBit) signature[64] ^= 1;
  const verified = ml_dsa65.verify(signature, message, publicKey, options);
  const onChainGroth16: {
    checked: boolean;
    verified: boolean | null;
    verifierContractId: string;
    error?: string;
  } = {
    checked: verifyOnTestnet,
    verified: null,
    verifierContractId: ids.groth16Verifier,
  };
  if (verifyOnTestnet) {
    try {
      const { a, b, c } = claim.proof;
      const values = xdr.ScVal.scvVec(
        publicInputsHex.map((h) => nativeToScVal(BigInt('0x' + h), { type: 'u256' })),
      );
      const args = [
        verificationKey(),
        struct({ a: bytes(a, 64), b: bytes(b, 128), c: bytes(c, 64) }),
        values,
      ];
      onChainGroth16.verified =
        (await simulate(await source(), ids.groth16Verifier, 'verify', args)).value === true;
    } catch {
      onChainGroth16.error = 'Testnet simulation unavailable. Check the connection and try again.';
    }
  }
  return Response.json({
    expandedFromCompactQr,
    proveMs,
    signMs,
    proof: claim.proof,
    publicSignals,
    publicInputsHex,
    mlDsa: {
      algorithm: 'NIST FIPS-204 ML-DSA-65 (CAP-87)',
      context: 'AEON_P30_HEIR_SEAL',
      publicKeyBytes: publicKey.length,
      signatureBytes: signature.length,
      signaturePreviewHex: Buffer.from(signature.subarray(0, 32)).toString('hex') + '...',
      tampered: tamperSigBit,
      verified,
    },
    claimMessage: {
      format: 'Soroban XDR recipient-bound claim',
      bytesLength: message.length,
      hexPreview: Buffer.from(message).toString('hex'),
    },
    onChainGroth16,
  });
}
