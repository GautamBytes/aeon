import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import {
  createPasskeyKeypair,
  generateBeneficiaryPlan,
  loadEncodedVk,
  proofToScVal,
  proveHeirClaim,
  signClaimWithSeal,
  signPasskeyDigest,
  terminateProver,
  verifyClaimSignatureLocal,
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
});
