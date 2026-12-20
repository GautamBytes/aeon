import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { compactQrPayloadFromSeal, generateBeneficiaryPlan } from './index.ts';
import { parseCard, preview } from './recovery.ts';

test('read a browser card and reject missing vault or inconsistent position', async () => {
  const plan = await generateBeneficiaryPlan([{ label: 'test', shareBps: 10000 }]);
  const input = compactQrPayloadFromSeal(plan.seals[0]);
  const vault = 'CDIXXNWLH7P6DOPQWUFR2HVKDCXXF2YBYWM62VQZCXJZ6GB5Z5RGVPHN';
  assert.equal(parseCard(JSON.stringify({ ...input, vault })).r, plan.merkleRootHex);
  assert.throws(() => parseCard(JSON.stringify(input)), /original AEON/);
  assert.throws(() => parseCard(JSON.stringify({ ...input, vault, i: 1 })), /original AEON/);
});

test('preview snapshot, rounding remainder and zero-value refusal', () => {
  assert.equal(preview(101n, 0n, 0, 3333), 33n);
  assert.equal(preview(68n, 101n, 3333, 3333), 33n);
  assert.equal(preview(35n, 101n, 6666, 3334), 35n);
  assert.throws(() => preview(1n, 0n, 0, 6000), /Zero payout/);
  assert.throws(() => preview(1n, 2n, 7000, 5000), /remaining allocation/);
});

test('reject malformed stdin without disclosing its contents', () => {
  const cli = fileURLToPath(new URL('../scripts/recover.ts', import.meta.url));
  const result = spawnSync(
    process.execPath,
    [cli, '--recipient', 'GCBVCD23X7N667I5BTATJFNJW4VIPEZHM72JO7M6JQ5GDM6ETKQLPPVJ'],
    { input: '{"s":"private-test-marker"', encoding: 'utf8' },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /original AEON/);
  assert.doesNotMatch(result.stderr + result.stdout, /private-test-marker/);
});

test('the final quote distinguishes tracked, migrated and older vaults', () => {
  assert.equal(preview(11501n, 10001n, 8500, 1500, 1501n), 1501n);
  assert.equal(preview(11501n, 10001n, 8500, 1500, null), 1500n);
  assert.equal(preview(11501n, 10001n, 8500, 1500), 11501n);
});
