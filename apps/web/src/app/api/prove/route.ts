import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { rpc as SorobanRpc } from '@stellar/stellar-sdk';
import {
  TESTNET_RPC_URL,
  buildCanonicalClaimMessage,
  expandCompactQrSeal,
  loadEncodedVk,
  proveHeirClaim,
  signClaimWithSeal,
  simulateGroth16VerifyOnChain,
  verifyClaimSignatureLocal,
  type CompactQrSeal,
  type HeirSeal,
} from '@aeon/sdk';

export const dynamic = 'force-dynamic';

function loadDeploymentJson(): {
  contracts: { aeonVault: string; groth16Verifier?: string };
  accounts: { owner: string };
} | null {
  try {
    const p = path.resolve(process.cwd(), '../../deployments/testnet-latest.json');
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      seal?: HeirSeal | CompactQrSeal;
      recipient?: string;
      vaultId?: string;
      tamperSigBit?: boolean;
      verifyOnTestnet?: boolean;
    };

    if (!body.seal || !body.recipient) {
      return NextResponse.json(
        { error: 'Both `seal` (full HeirSeal or compact QR JSON) and `recipient` Stellar address are required' },
        { status: 400 },
      );
    }

    const expandedFromCompactQr = !('pkHex' in body.seal);
    const seal = await expandCompactQrSeal(body.seal);

    const dep = loadDeploymentJson();
    const vaultId = body.vaultId || dep?.contracts.aeonVault;
    if (!vaultId || !vaultId.startsWith('C')) {
      return NextResponse.json(
        { error: 'A valid Soroban vault contract ID (C...) is required for XDR claim binding' },
        { status: 400 },
      );
    }

    const artifactsDir = path.resolve(process.cwd(), '../../circuits/artifacts');
    const proofRes = await proveHeirClaim(seal, artifactsDir);

    // Exact byte-for-byte Soroban XDR canonical claim_message (verified against AeonVault::claim_message)
    const claimBytes = buildCanonicalClaimMessage(
      vaultId,
      body.recipient.trim(),
      seal.nullifierHex,
      seal.shareBps,
    );

    const tSign0 = performance.now();
    const signature = signClaimWithSeal(seal, claimBytes);
    const signMs = Math.round(performance.now() - tSign0);

    const sigToCheck = Uint8Array.from(signature);
    if (body.tamperSigBit) {
      sigToCheck[64] ^= 0x01; // Flip 1 bit to demonstrate fail-closed CAP-87 verification
    }

    const sigValid = verifyClaimSignatureLocal(seal.pkHex, claimBytes, sigToCheck);

    // Optional live Stellar Protocol 30 Testnet BN254 Groth16 RPC verification
    let onChainGroth16: {
      checked: boolean;
      verified: boolean | null;
      verifierContractId: string | null;
      error?: string;
    } = {
      checked: false,
      verified: null,
      verifierContractId: dep?.contracts.groth16Verifier ?? null,
    };

    if (body.verifyOnTestnet && dep?.contracts.groth16Verifier && dep?.accounts.owner) {
      try {
        const server = new SorobanRpc.Server(TESTNET_RPC_URL);
        const vk = loadEncodedVk(artifactsDir);
        const verified = await simulateGroth16VerifyOnChain(
          server,
          dep.accounts.owner,
          dep.contracts.groth16Verifier,
          vk,
          proofRes.proof,
          proofRes.publicInputsHex,
        );
        onChainGroth16 = {
          checked: true,
          verified,
          verifierContractId: dep.contracts.groth16Verifier,
        };
      } catch (rpcErr) {
        onChainGroth16 = {
          checked: true,
          verified: false,
          verifierContractId: dep.contracts.groth16Verifier,
          error: rpcErr instanceof Error ? rpcErr.message : 'Testnet RPC simulation failed',
        };
      }
    }

    return NextResponse.json({
      expandedFromCompactQr,
      proveMs: proofRes.proveMs,
      signMs,
      proof: proofRes.proof,
      publicSignals: proofRes.publicSignals,
      publicInputsHex: proofRes.publicInputsHex,
      mlDsa: {
        algorithm: 'NIST FIPS-204 ML-DSA-65 (CAP-87)',
        context: 'AEON_P30_HEIR_SEAL',
        publicKeyBytes: seal.pkHex.length / 2,
        signatureBytes: sigToCheck.length,
        signaturePreviewHex: Buffer.from(sigToCheck.subarray(0, 32)).toString('hex') + '...',
        tampered: Boolean(body.tamperSigBit),
        verified: sigValid,
      },
      claimMessage: {
        format: 'Exact Soroban XDR canonical payload (vault_xdr : recipient_xdr : nullifier : share_bps_be)',
        bytesLength: claimBytes.length,
        hexPreview: Buffer.from(claimBytes).toString('hex'),
      },
      onChainGroth16,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Proving failed' },
      { status: 400 },
    );
  }
}
