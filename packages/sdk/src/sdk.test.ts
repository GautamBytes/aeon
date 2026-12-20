import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import {
  buildCanonicalClaimMessage,
  buildCanonicalHeartbeatDigest,
  compactQrPayloadFromSeal,
  createPasskeyKeypair,
  expandCompactQrSeal,
  generateBeneficiaryPlan,
  loadEncodedVk,
  proofToScVal,
  proveHeirClaim,
  signClaimWithSeal,
  signPasskeyDigest,
  terminateProver,
  verifyClaimSignatureLocal,
  verifyPasskeyDigestLocal,
  vkToScVal,
} from './index.ts';

after(async () => {
  await terminateProver();
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS_DIR = path.resolve(__dirname, '../../../circuits/artifacts');

test('generates 3-heir ML-DSA-65 plan matching circuit Merkle root & proves Groth16', async () => {
  const plan = await generateBeneficiaryPlan([
    {
      label: 'Alice (60%)',
      shareBps: 6000,
      seedHex: '11'.repeat(32),
      claimSalt: '11111111111111111111111111111',
    },
    {
      label: 'Bob (25%)',
      shareBps: 2500,
      seedHex: '22'.repeat(32),
      claimSalt: '22222222222222222222222222222',
    },
    {
      label: 'Carol (15%)',
      shareBps: 1500,
      seedHex: '33'.repeat(32),
      claimSalt: '33333333333333333333333333333',
    },
  ]);

  const fixture = JSON.parse(
    readFileSync(path.join(ARTIFACTS_DIR, 'e2e_3heirs_vector.json'), 'utf8'),
  );
  assert.equal(plan.merkleRootHex, fixture.merkleRootHex);
  assert.equal(plan.totalBps, 10000);
  assert.equal(plan.seals[0].pkHex.length, 1952 * 2);

  // Sign & verify claim payload with ML-DSA-65 + AEON_P30_HEIR_SEAL context
  const claimMsg = new TextEncoder().encode('AEON_CLAIM_V1:test_vault:alice:6000');
  const sig = signClaimWithSeal(plan.seals[0], claimMsg);
  assert.equal(sig.length, 3309);
  assert.equal(verifyClaimSignatureLocal(plan.seals[0].pkHex, claimMsg, sig), true);

  // Flip 1 bit -> must fail
  const tampered = Uint8Array.from(sig);
  tampered[42] ^= 0x01;
  assert.equal(verifyClaimSignatureLocal(plan.seals[0].pkHex, claimMsg, tampered), false);

  // Generate real BN254 Groth16 proof in pure Node
  const res = await proveHeirClaim(plan.seals[0], ARTIFACTS_DIR);
  assert.equal(res.proof.a.length, 128); // 64 bytes hex
  assert.equal(res.proof.b.length, 256); // 128 bytes hex
  assert.equal(res.proof.c.length, 128); // 64 bytes hex
  assert.equal(res.publicSignals.length, 5);

  // Verify Soroban ScVal XDR round-trip
  const vk = loadEncodedVk(ARTIFACTS_DIR);
  const vkScVal = vkToScVal(vk);
  const proofScVal = proofToScVal(res.proof);
  assert.ok(vkScVal.toXDR().length > 0);
  assert.ok(proofScVal.toXDR().length > 0);
});

test('generates secp256r1 passkey and produces 64-byte low-S signature', () => {
  const kp = createPasskeyKeypair('77'.repeat(32));
  assert.equal(kp.publicKeyHex.length, 65 * 2);
  assert.ok(kp.publicKeyHex.startsWith('04'));
  const digest = new Uint8Array(32).fill(0x5a);
  const sig = signPasskeyDigest(kp.secretHex, digest);
  assert.equal(sig.length, 64);
  assert.equal(verifyPasskeyDigestLocal(kp.publicKeyHex, digest, sig), true);
});

test('enforces 10,000 bps sum, round-trips compact QR seal, and builds canonical XDR claim message', async () => {
  await assert.rejects(
    () =>
      generateBeneficiaryPlan([
        { label: 'Partial Heir', shareBps: 8500 },
      ]),
    /must equal 10,000/,
  );

  const plan = await generateBeneficiaryPlan([
    { label: 'Alice', shareBps: 6000, seedHex: '11'.repeat(32), claimSalt: '123456' },
    { label: 'Bob', shareBps: 4000, seedHex: '22'.repeat(32), claimSalt: '654321' },
  ]);
  const qr = compactQrPayloadFromSeal(plan.seals[0]);
  const expanded = await expandCompactQrSeal(qr);
  assert.deepEqual(expanded, plan.seals[0]);

  const vaultId = 'CBUE7NOD2QHNSWPRZ235KNFWMDK3UYCQCFBQV57JWWNAJMUMYYKWBNE2';
  const recipient = 'GCS4IEOZ6HD3DJPBC7C3BGDZSZXUBF6JIEHNP5IU2DD7INI6NMPSTB2O';
  const msg = buildCanonicalClaimMessage(vaultId, recipient, expanded.nullifierHex, expanded.shareBps);
  assert.equal(Buffer.from(msg.subarray(0, 14)).toString('utf8'), 'AEON_CLAIM_V1:');
  assert.equal(Buffer.from(msg.subarray(msg.length - 4)).readUInt32BE(0), 6000);

  const hbDigest = buildCanonicalHeartbeatDigest(vaultId, 0);
  assert.equal(hbDigest.length, 32);
});

test('seed-free planning matches a private card and proves its exact root and nullifier', async () => {
  const { generatePublicPlan } = await import('./crypto.ts');
  const plan = await generateBeneficiaryPlan([{ label: 'A', shareBps: 10000 }]);
  const { seedHex, ...witness } = plan.seals[0];
  const publicPlan = await generatePublicPlan([witness]);
  assert.deepEqual(publicPlan.seals, [witness]);
  assert.equal(JSON.stringify(publicPlan).includes(seedHex), false);
  const result = await proveHeirClaim(publicPlan.seals[0], ARTIFACTS_DIR);
  assert.deepEqual(result.publicInputsHex.slice(0, 2), [witness.merkleRootHex, witness.nullifierHex]);
  await assert.rejects(generatePublicPlan([{...witness, pkHex: 'bad'}]), /public key/);
});
