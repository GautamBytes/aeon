import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const port = process.env.AEON_PORT || '34978';
const url = 'http://localhost:' + port;
const out = process.env.AEON_EVIDENCE || 'output/verification';
if (!process.argv.includes('--live')) {
  console.log(
    'Supply --live to create disposable Stellar Testnet accounts and transactions, rotate a plan, exercise a guardian, and settle one share with the CLI.',
  );
  process.exit(0);
}
await mkdir(out, { recursive: true });
assert.equal(
  await fetch(url).then(
    () => true,
    () => false,
  ),
  false,
  'port in use',
);
const server = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', port],
  { cwd: 'apps/web', stdio: 'inherit' },
);
const button = (p, name) => p.getByRole('button', { name }).first();
const receipts = [];
let browser;
async function open() {
  const p = await browser.newPage({ viewport: { width: 1240, height: 910 } });
  p.setDefaultTimeout(80000);
  p.on('response', async (r) => {
    if (r.url().endsWith('/api/estate') && r.ok()) {
      const v = await r.json();
      if (v.hash) {
        receipts.push(v.hash);
        console.log('confirmed', r.request().postDataJSON().action, v.hash);
      }
    }
  });
  await p.goto(url);
  return p;
}
async function step(p, name, goal) {
  await button(p, name).click();
  const alert = p.locator('main [role=alert]');
  await goal.or(alert).first().waitFor();
  if (await alert.count()) throw Error(await alert.innerText());
  console.log('passed', String(name));
}
async function card(o) {
  return decodeURIComponent(
    (await o.getByRole('link', { name: 'Save card 1' }).getAttribute('href')).split(',')[1],
  );
}
try {
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await wait(250);
  }
  browser = await chromium.launch({ channel: process.env.AEON_CHANNEL || undefined });
  const o = await open(),
    g = await open();
  await step(g, /Guardian/, button(g, /Get guardian/));
  const fund = step(g, /Get guardian/, g.locator('article code'));
  await step(o, /Create a vault/, button(o, /Open Testnet/));
  await o.locator('select').selectOption('20');
  await step(o, /Open Testnet/, button(o, /Deposit test/));
  await fund;
  const address = await g.locator('article code').innerText();
  await o.getByLabel('Amount in XLM').fill('0.0010003');
  await step(o, /Deposit test/, button(o, /Prepare cards/));
  await step(o, /Prepare cards/, button(o, /Seal on Testnet/));
  await step(o, /Seal on Testnet/, button(o, /Enable passkey/));
  const old = await card(o);
  const vault = JSON.parse(old).vault;
  await o.getByText('Timing and emergency guardian').click();
  await o.getByLabel('Guardian public address').fill(address);
  await step(o, /Assign guardian/, o.getByRole('link', { name: /Guardian assigned/ }));
  await g.getByLabel('Vault ID').fill(vault);
  await step(g, /Inspect vault/, button(g, /Apply emergency/));
  await step(g, /Apply emergency/, g.getByText(/Hold active/));
  await g.screenshot({ path: out + '/guardian.png', fullPage: true });
  await step(o, /Refresh vault/, o.getByText(/Emergency hold · 300s/));
  await step(o, /Revoke guardian/, o.getByRole('link', { name: /Guardian removed/ }));
  await o.getByText('Storage and continuity').click();
  await step(o, /Renew storage/, o.getByRole('link', { name: /Storage renewal/ }));
  await step(o, /Edit split/, button(o, /Prepare cards/));
  await o.getByLabel('Share %').nth(0).fill('55');
  await o.getByLabel('Share %').nth(1).fill('45');
  await step(o, /Prepare cards/, button(o, /Replace all/));
  await step(o, /Replace all/, button(o, /Enable passkey/));
  const next = await card(o);
  assert.notEqual(JSON.parse(next).r, JSON.parse(old).r);
  await g.getByRole('button', { name: /Claim a share/ }).click();
  await g.locator('textarea').fill(old);
  await button(g, /Check card/).click();
  await g.getByText(/does not match the plan sealed/).waitFor();
  console.log('old credential rejected after replacement');
  const cli = (submit) =>
    spawnSync(
      process.execPath,
      ['packages/sdk/scripts/recover.ts', '--recipient', address, ...(submit ? ['--submit'] : [])],
      { encoding: 'utf8', input: next, timeout: 110000 },
    );
  const dry = cli(false);
  assert.equal(dry.status, 0, dry.stderr);
  const quote = JSON.parse(dry.stdout);
  assert.equal(quote.estimatedStroops, '5501');
  assert.ok(!quote.submitted);
  await wait((quote.remainingSeconds + 5) * 1000);
  const paid = cli(true);
  assert.equal(paid.status, 0, paid.stderr);
  const result = JSON.parse(paid.stdout);
  assert.equal(result.paidStroops, quote.estimatedStroops);
  await writeFile(out + '/guardian.json', JSON.stringify({ vault, receipts, result }, null, 2));
  await step(o, /Refresh vault/, o.getByText('Claimed 55%'));
  console.log('independent claim confirmed', result.hash, result.paidStroops);
} finally {
  await browser?.close();
  server.kill();
}
