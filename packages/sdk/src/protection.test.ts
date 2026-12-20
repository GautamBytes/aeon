import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  protectCards,
  unlockCard,
  protectPlan,
  openBackup,
  isProtected,
  needsKeyFile,
} from './protection.ts';
import { decodeProtectedHeader } from 'jose';
const examples = ['private-alpha-credential', 'private-beta-credential'];
const passphrase = 'test-only backup password 2026';
const settings = { enabled: true, twoPart: true, passphrase, confirm: passphrase };

test('separate authenticated card exports, no unprotected fallback', async () => {
  const [a, b] = await protectCards(examples, false);
  assert.ok(isProtected(a.text));
  assert.equal(isProtected(examples[0]), false);
  assert.equal(needsKeyFile(a.text), false);
  assert.ok(!a.text.includes(examples[0]));
  assert.notEqual(a.code, b.code);
  assert.equal(await unlockCard(a.text, a.code!), examples[0]);
  await assert.rejects(unlockCard(a.text, b.code!), /unlock/i);
  const obj = JSON.parse(a.text);
  const segments = obj.jwe.split('.');
  segments[3] = (segments[3][0] === 'Z' ? 'X' : 'Z') + segments[3].slice(1);
  await assert.rejects(
    unlockCard(JSON.stringify({ ...obj, jwe: segments.join('.') }), a.code!),
    /unlock/i,
  );
});
test('protected cards require their own factor and code', async () => {
  const [a, b] = await protectCards(examples, true);
  assert.ok(needsKeyFile(a.text));
  assert.ok(a.keyFile && b.keyFile);
  assert.equal(await unlockCard(a.text, a.code!, a.keyFile), examples[0]);
  for (const [code, key] of [
    [a.code!, undefined],
    [a.code!, b.keyFile],
    [b.code!, a.keyFile],
    ['', a.keyFile],
  ]) {
    await assert.rejects(unlockCard(a.text, code!, key), /unlock/i);
  }
  assert.equal(needsKeyFile('x'.repeat(20000)), false);
});
test('owner password and card code serve different roles', async () => {
  const bundle = (await protectPlan(examples, settings))!;
  const meta = decodeProtectedHeader(JSON.parse(bundle.backup).jwe);
  assert.equal(meta.p2c, 600000);
  assert.equal(meta.enc, 'A256GCM');
  for (const secret of [...examples, passphrase, bundle.cards[0].code!])
    assert.ok(!bundle.backup.includes(secret));
  assert.deepEqual((await openBackup(bundle.backup, passphrase)).original, examples);
  const restored = (await openBackup(bundle.backup, passphrase)).bundle;
  assert.deepEqual(
    restored.cards,
    bundle.cards.map(({ text }) => ({ text })),
  );
  assert.equal(restored.backup, bundle.backup);
  await assert.rejects(openBackup(bundle.backup, 'wrong test password'), /backup/i);
  await assert.rejects(openBackup(bundle.cards[0].text, passphrase), /backup/i);
  await assert.rejects(unlockCard(bundle.backup, passphrase), /unlock/i);
  assert.equal(await protectPlan(examples, { ...settings, enabled: false }), undefined);
  await assert.rejects(protectPlan(examples, { ...settings, confirm: 'no' }));
  await assert.rejects(
    protectPlan(examples, { ...settings, passphrase: 'small', confirm: 'small' }),
  );
});

test('CLI takes the unlock code via stdin and refuses the wrong key without printing private material', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'aeon-cli-test-'));
  const [a, b] = await protectCards(examples, true);
  try {
    writeFileSync(join(dir, 'card'), a.text);
    writeFileSync(join(dir, 'file'), b.keyFile!);
    const run = spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL('../scripts/recover.ts', import.meta.url)),
        '--recipient',
        'GCBVCD23X7N667I5BTATJFNJW4VIPEZHM72JO7M6JQ5GDM6ETKQLPPVJ',
        '--card',
        join(dir, 'card'),
        '--code-stdin',
        '--key-file',
        join(dir, 'file'),
      ],
      { input: a.code!, encoding: 'utf8' },
    );
    assert.equal(run.status, 1);
    assert.match(run.stderr, /Could not unlock/);
    for (const sensitive of [a.code!, a.text, b.keyFile!, ...examples])
      assert.ok(!(run.stdout + run.stderr).includes(sensitive));
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
