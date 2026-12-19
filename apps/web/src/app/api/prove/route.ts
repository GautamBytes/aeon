import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import {
  proveHeirClaim,
  signClaimWithSeal,
  verifyClaimSignatureLocal,
  type HeirSeal,
} from '@aeon/sdk';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      seal?: HeirSeal;
      recipient?: string;
      vaultId?: string;
      tamperSigBit?: boolean;
    };

    if (!body.seal || !body.recipient) {
      return NextResponse.json(
        { error: 'Both `seal` and `recipient` Stellar address are required' },
        { status: 400 },
      );
    }

    const artifactsDir = path.resolve(process.cwd(), '../../circuits/artifacts');
    const proofRes = await proveHeirClaim(body.seal, artifactsDir);

    const claimPayloadStr = `AEON_CLAIM_V1:${body.vaultId ?? 'TESTNET_VAULT'}:${body.recipient}:${body.seal.nullifierHex}:${body.seal.shareBps}`;
    const claimBytes = new TextEncoder().encode(claimPayloadStr);

    const tSign0 = performance.now();
    const signature = signClaimWithSeal(body.seal, claimBytes);
    const signMs = Math.round(performance.now() - tSign0);

    const sigToCheck = Uint8Array.from(signature);
    if (body.tamperSigBit) {
      sigToCheck[64] ^= 0x01; // Flip 1 bit to demonstrate fail-closed CAP-87 verification
    }

    const sigValid = verifyClaimSignatureLocal(body.seal.pkHex, claimBytes, sigToCheck);

    return NextResponse.json({
      proveMs: proofRes.proveMs,
      signMs,
      proof: proofRes.proof,
      publicSignals: proofRes.publicSignals,
      publicInputsHex: proofRes.publicInputsHex,
      mlDsa: {
        algorithm: 'NIST FIPS-204 ML-DSA-65 (CAP-87)',
        context: 'AEON_P30_HEIR_SEAL',
        publicKeyBytes: body.seal.pkHex.length / 2,
        signatureBytes: sigToCheck.length,
        signaturePreviewHex: Buffer.from(sigToCheck.subarray(0, 32)).toString('hex') + '...',
        tampered: Boolean(body.tamperSigBit),
        verified: sigValid,
      },
      claimMessagePreview: claimPayloadStr,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Proving failed' },
      { status: 400 },
    );
  }
}
