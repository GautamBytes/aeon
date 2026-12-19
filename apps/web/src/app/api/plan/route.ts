import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import {
  compactQrPayloadFromSeal,
  generateBeneficiaryPlan,
  type HeirInputSpec,
} from '@aeon/sdk';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { heirs?: HeirInputSpec[] };
    const heirs = body.heirs;
    if (!Array.isArray(heirs) || heirs.length === 0) {
      return NextResponse.json({ error: 'Provide at least 1 beneficiary' }, { status: 400 });
    }

    const plan = await generateBeneficiaryPlan(heirs);

    // Compact QR payload (contains 32B seed + salt + share + path; 1,952B pk is deterministically derived!)
    const sealsWithQr = await Promise.all(
      plan.seals.map(async (seal) => {
        const compactQrJson = JSON.stringify(compactQrPayloadFromSeal(seal));
        const qrSvg = await QRCode.toString(compactQrJson, {
          type: 'svg',
          errorCorrectionLevel: 'M',
          margin: 1,
          color: { dark: '#0b0d12', light: '#f6f2e8' },
        });
        return {
          ...seal,
          qrSvg,
          qrBytes: compactQrJson.length,
          compactQrJson,
        };
      }),
    );

    return NextResponse.json({
      merkleRootHex: plan.merkleRootHex,
      totalBps: plan.totalBps,
      seals: sealsWithQr,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate beneficiary plan' },
      { status: 400 },
    );
  }
}
