import path from 'node:path';
import { generatePublicPlan, proveHeirClaim } from '@aeon/sdk';

function publicInput(value: unknown) {
  if (!value || typeof value !== 'object') throw new Error('Missing card');
  const { pkHex, shareBps } = value as Record<string, unknown>;
  if (
    typeof pkHex !== 'string' ||
    !/^[0-9a-f]{3904}$/.test(pkHex) ||
    typeof shareBps !== 'number' ||
    !Number.isInteger(shareBps) ||
    shareBps < 1 ||
    shareBps > 10000
  ) {
    throw new Error('Invalid share or key');
  }
  return { pkHex, shareBps };
}

const decimal = (v: unknown) => typeof v === 'string' && /^(0|[1-9][0-9]{0,76})$/.test(v);

export async function POST(req: Request) {
  try {
    if (
      Number(req.headers.get('content-length')) > 80000 ||
      !req.headers.get('content-type')?.startsWith('application/json')
    ) {
      return Response.json({ error: 'Invalid card request' }, { status: 400 });
    }
    const body = await req.json();
    if (body.action === 'plan' && Array.isArray(body.heirs)) {
      const plan = await generatePublicPlan(
        body.heirs.map((v: unknown) => ({ ...publicInput(v), label: '' })),
      );
      return Response.json(plan);
    }
    const { pathElements, pathIndices, claimSalt } = body;
    if (
      body.action !== 'prove' ||
      !decimal(claimSalt) ||
      BigInt(claimSalt) >= 1n << 248n ||
      !Array.isArray(pathElements) ||
      pathElements.length !== 4 ||
      !pathElements.every(decimal) ||
      !Array.isArray(pathIndices) ||
      pathIndices.length !== 4 ||
      !pathIndices.every((v) => v === 0 || v === 1)
    ) {
      throw new Error('Invalid proof input');
    }
    const result = await proveHeirClaim(
      { ...publicInput(body), claimSalt, pathElements, pathIndices },
      path.resolve(process.cwd(), '../../circuits/artifacts'),
    );
    const [root, nullifierHex] = result.publicInputsHex;
    return Response.json({ root, nullifierHex, proof: result.proof });
  } catch {
    return Response.json(
      {
        error:
          'Check the card data and beneficiary shares. Proof generation requires the local circuit files.',
      },
      { status: 400 },
    );
  }
}
