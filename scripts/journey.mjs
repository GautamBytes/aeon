import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import path from 'node:path';

const port = Number(process.env.AEON_PORT || 34873);
const url = 'http://localhost:' + port;
const out = path.resolve(process.env.AEON_EVIDENCE || 'output/verification');
const live = process.argv.includes('--live');
const external = process.argv.includes('--external');
if (process.argv.includes('--help')) {
  console.log(
    'pnpm verify:browser [--external] [--doctor] [--live] [--only-live]. Default runs a local production server, reads Testnet state, tests the UI and makes no ledger writes. --live creates disposable Testnet wallets and transactions.',
  );
  process.exit(0);
}
async function doctor() {
  const res = await fetch(url + '/api/deployment', { signal: AbortSignal.timeout(30000) });
  assert.ok(res.ok);
  const dep = await res.json();
  assert.ok(dep.deployment.contracts.aeonRegistry);
  assert.equal(dep.liveOnChain?.version, 2);
  console.log('Live registry and V2 vault available', dep.deployment.contracts.aeonRegistry);
}
if (process.argv.includes('--doctor')) {
  await doctor();
  process.exit(0);
}
await mkdir(out, { recursive: true });
const traffic = [],
  errors = [];
let browser, server;
const btn = (p, name) => p.getByRole('button', { name }).first();
const shot = async (p, name) => {
  await p.evaluate(() => document.fonts.ready);
  return p.screenshot({
    path: path.join(out, name + '.png'),
    fullPage: true,
    animations: 'disabled',
  });
};
async function page(width = 1376) {
  const p = await browser.newPage({
    viewport: { width, height: 900 },
    deviceScaleFactor: live && width > 400 ? 2 : 1,
  });
  p.setDefaultTimeout(60000);
  p.on('pageerror', (err) => errors.push(err.message));
  p.on('request', (r) => {
    if (r.method() === 'POST') traffic.push(r.postData() || '');
  });
  return p;
}
async function fit(p) {
  const sizes = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(sizes[0] <= sizes[1], 'Overflow ' + sizes);
}
async function ready(p, locator) {
  await locator.or(p.locator('main [role=alert]')).first().waitFor({ timeout: 100000 });
  if (await p.locator('main [role=alert]').count())
    throw Error(await p.locator('main [role=alert]').first().innerText());
}
async function action(p, name, next) {
  await btn(p, name).click();
  await ready(p, btn(p, next));
  console.log('Passed', String(name));
}
async function runLive() {
  const owner = await page();
  const c = await owner.context().newCDPSession(owner);
  await c.send('WebAuthn.enable');
  await c.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const receipts = [];
  let nonce = 0;
  owner.on('response', async (r) => {
    if (r.url().endsWith('/api/estate') && r.ok()) {
      const d = await r.json();
      if (d.heartbeatNonce) nonce = d.heartbeatNonce;
      if (d.hash) receipts.push(d.hash);
      if ('heartbeatNonce' in d)
        console.log('Ledger', d.balance, d.remaining, d.heartbeatNonce, d.enrolled);
    }
  });
  await owner.goto(url);
  await shot(owner, 'home');
  await action(owner, /Create a vault/, /Open Testnet/);
  await shot(owner, 'interval');
  await action(owner, /Open Testnet/, /Deposit test/);
  const input = owner.getByLabel('Amount in XLM');
  await input.fill('0.0000001');
  assert.ok(await btn(owner, /Deposit test/).isDisabled());
  await input.fill('10');
  await shot(owner, 'fund');
  await action(owner, /Deposit test/, /Prepare cards/);
  await owner.getByLabel('Name 1').fill('Test heir 473');
  await action(owner, /Prepare cards/, /Seal on Testnet/);
  await owner.getByLabel('Share %').first().fill('50');
  assert.equal(await btn(owner, /Seal on Testnet/).count(), 0);
  assert.ok(await btn(owner, /Prepare cards/).isDisabled());
  await owner.getByLabel('Share %').first().fill('60');
  await action(owner, /Prepare cards/, /Seal on Testnet/);
  await shot(owner, 'allocation');
  let seals = 0;
  if (process.argv.includes('--drop-seal')) {
    await owner.route('**/api/estate', async route => {
      if (route.request().postDataJSON().action !== 'seal') return route.continue();
      assert.equal(++seals, 1);
      const response = await route.fetch({ timeout: 100000 });
      assert.ok(response.ok());
      const { hash } = await response.json();
      assert.match(hash, /^[a-f0-9]{64}$/);
      receipts.push(hash);
      await route.abort('connectionreset');
    });
  }
  await action(owner, /Seal on Testnet/, /Enable passkey/);
  if (process.argv.includes('--drop-seal')) {
    assert.equal(seals, 1);
    console.log('Recovered the sealed root after losing the response. One seal sent.');
  }
  const backup = decodeURIComponent(
    (await owner.getByRole('link', { name: 'Save private backup' }).getAttribute('href')).split(
      ',',
    )[1],
  );
  await owner.reload();
  await action(owner, /Resume vault/, /Enable passkey/);
  assert.equal(await owner.getByRole('link', { name: 'Save card 1' }).count(), 0);
  await owner.getByLabel('Restore private backup').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  });
  await ready(owner, owner.getByRole('link', { name: 'Save card 1' }));
  console.log('Owner controls restored on reload, backup checked');
  await action(owner, /Enable passkey/, /Check in with passkey/);
  await btn(owner, /Check in with passkey/).click();
  await ready(owner, owner.getByRole('link', { name: /Check-in/ }));
  await owner.getByText(/seconds left at last refresh/).waitFor();
  const link = await owner.getByRole('link', { name: 'Save card 1' }).getAttribute('href');
  const qr = decodeURIComponent(link.split(',')[1]);
  const card = JSON.parse(qr);
  const img = owner.getByRole('img', { name: /Private QR for Test heir/ });
  await owner.getByText(/Renewing the check-in/).waitFor({ state: 'hidden' });
  assert.equal(nonce, 1);
  const png = await img.screenshot();
  await owner.screenshot({
    path: path.join(out, 'sealed.png'),
    fullPage: true,
    mask: [owner.locator('article img')],
    maskColor: '#143e38',
  });

  const heir = await page(390);
  await heir.goto(url);
  await action(heir, /I have a card/, /Check card/);
  await heir
    .getByLabel('Card file')
    .setInputFiles({ name: 'card.png', mimeType: 'image/png', buffer: png });
  await ready(heir, heir.getByText('Or paste card JSON'));
  await heir.waitForFunction(
    () =>
      document.querySelector('textarea').value.length > 0 ||
      document.querySelector('main [role=alert]'),
  );
  if (await heir.locator('main [role=alert]').count())
    throw Error(await heir.locator('main [role=alert]').innerText());
  assert.ok((await heir.locator('textarea').inputValue()) === qr, 'QR did not round-trip');
  await btn(heir, /Check card/).click();
  await ready(heir, heir.getByText(/Your share/));
  await fit(heir);
  assert.ok(
    !traffic.some((t) => t.includes(card.s) || t.includes('Test heir 473')),
    'Secret or name left the browser',
  );
  const recipient = await heir.locator('details code').textContent();
  console.log('Private QR recovered on phone, waiting for ledger', card.vault, recipient);
  await heir.screenshot({
    path: path.join(out, 'window.png'),
    fullPage: true,
    mask: [heir.locator('textarea')],
    maskColor: '#143e38',
  });
  const cli = spawnSync(
    process.execPath,
    ['packages/sdk/scripts/recover.ts', '--recipient', recipient],
    { input: qr, encoding: 'utf8', timeout: 60000 },
  );
  assert.equal(cli.status, 0, cli.stderr);
  const rehearsal = JSON.parse(cli.stdout);
  assert.ok(
    rehearsal.membershipVerified && rehearsal.localSignatureVerified && !rehearsal.submitted,
  );
  assert.equal(rehearsal.estimatedStroops, '60000000');
  await writeFile(path.join(out, 'cli.json'), cli.stdout);
  console.log('CLI verified separate card proof and estimated 6 XLM');
  await ready(heir, btn(heir, /Claim test/));
  await btn(heir, /Rehearse without/).click();
  await ready(heir, heir.getByText(/Simulation passed for 6 XLM/));
  console.log('Read-only ledger simulation succeeded');
  await btn(heir, /Claim test/).click();
  await ready(heir, heir.getByText('Received 6 XLM'));
  await fit(heir);
  await shot(heir, 'payout');
  await verifyCredit(heir, recipient, card.vault, receipts, '6.0000000', 'payout');
  await btn(heir, /Check another/).click();
  await heir.locator('textarea').fill(qr);
  await btn(heir, /Check card/).click();
  await heir.getByText(/already been claimed/).waitFor();
  await btn(owner, /Refresh vault/).click();
  await owner.getByText('Claimed 60%').waitFor();
  assert.ok(!traffic.some((t) => t.includes(card.s) || t.includes('Test heir 473')));
  assert.equal(receipts.length, 4);
  console.log('6 XLM credited, repeat blocked, owner sees 60% claimed');
  const cardLink = await owner.getByRole('link', { name: 'Save card 2' }).getAttribute('href');
  const second = decodeURIComponent(cardLink.split(',')[1]);
  const bob = await page(390);
  await bob.goto(url);
  await action(bob, /I have a card/, /Check card/);
  await bob.getByLabel('Card file').setInputFiles({
    name: 'card.json',
    mimeType: 'application/json',
    buffer: Buffer.from(second),
  });
  await action(bob, /Check card/, /Claim test/);
  const recipient2 = await bob.locator('details code').textContent();
  assert.notEqual(recipient2, recipient);
  await btn(bob, /Claim test/).click();
  await ready(bob, bob.getByText('Received 4 XLM'));
  await shot(bob, 'second');
  await verifyCredit(bob, recipient2, card.vault, receipts, '4.0000000', 'second');
  assert.ok(!traffic.some((t) => t.includes(JSON.parse(second).s)));
  await btn(owner, /Refresh vault/).click();
  await owner.getByText('Claimed 100%').waitFor();
  await owner.locator('article').getByText('0 XLM', { exact: true }).waitFor();
  await owner.locator('aside').getByText('0 XLM', { exact: true }).waitFor();
  await owner.screenshot({
    path: path.join(out, 'settled.png'),
    fullPage: true,
    mask: [owner.locator('article img')],
    maskColor: '#143e38',
  });
  console.log('4 XLM credited, 100% claimed, no remaining funds');
}
async function verifyCredit(heir, recipient, vault, receipts, amount, name) {
  const tx = await heir.getByRole('link', { name: /View payout/ }).getAttribute('href');
  assert.match(tx, /^https:\/\/horizon-testnet\.stellar\.org\/transactions\/[a-f0-9]{64}$/);
  let credit;
  for (let i = 0; i < 8 && !credit; i++) {
    const res = await fetch(tx + '/effects');
    if (res.ok)
      credit = (await res.json())._embedded.records.find(
        (e) => e.type === 'account_credited' && e.account === recipient && e.amount === amount,
      );
    if (!credit) await wait(2000);
  }
  assert.ok(credit, 'Payout missing on Horizon');
  await writeFile(
    path.join(out, name + '.json'),
    JSON.stringify({ vault, receipts, tx, credit }, null, 2),
  );
}
try {
  if (!external) {
    assert.equal(
      await fetch(url).then(
        () => true,
        () => false,
      ),
      false,
      'Port already in use',
    );
    server = spawn(
      process.execPath,
      ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', String(port)],
      { cwd: 'apps/web', stdio: 'inherit' },
    );
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw Error('Server stopped');
      if (
        await fetch(url).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await wait(250);
    }
  }
  browser = await chromium.launch({ channel: process.env.AEON_CHANNEL || undefined });
  if (live) {
    await doctor();
    await runLive();
  }
  if (!process.argv.includes('--only-live')) await regression();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server?.kill();
}
async function regression() {
  const start = traffic.length;
  const study = await page(390);
  await study.goto(url + '/study');
  assert.ok(await btn(study, /Start trial/).isDisabled());
  await study.getByRole('checkbox').first().check();
  await action(study, /Start trial/, /Finish trial/);
  await btn(study, /Record help/).click();
  await btn(study, /Finish trial/).click();
  const sample = JSON.parse(await study.locator('pre').innerText());
  assert.equal(sample.assists, 1);
  await btn(study, /Clear/).click();
  assert.equal(await study.locator('pre').count(), 0);
  await fit(study);
  await study.close();
  const p = await page(390);
  await p.goto(url);
  await fit(p);
  await shot(p, 'phone');
  await action(p, /Create a vault/, /Open Testnet/);
  await fit(p);
  await action(p, /Claim a share/, /Check card/);
  await fit(p);
  await p.locator('textarea').fill('{}');
  await btn(p, /Check card/).click();
  await p.locator('main [role=alert]').waitFor();
  assert.equal(traffic.length, start);
  await Promise.all([
    p.waitForResponse((r) => r.url().endsWith('/api/deployment')),
    p.goto(url + '/lab'),
  ]);
  await p
    .getByText(/Protocol 30 Contracts/)
    .first()
    .waitFor();
  await fit(p);
  await shot(p, 'lab-mobile');
  await btn(p, /QR Studio/).click();
  await fit(p);
  const share = p.getByRole('spinbutton').first();
  await share.fill('5000');
  assert.ok(await btn(p, /Generate Quantum/).isDisabled());
  await share.fill('6000');
  await action(p, /Generate Quantum/, /Prove QR/);
  await fit(p);
  await share.fill('5000');
  await p.getByRole('spinbutton').nth(1).fill('3500');
  assert.equal(await btn(p, /Print Physical/).count(), 0);
  assert.equal(await btn(p, /Prove QR/).count(), 0);
  await action(p, /Generate Quantum/, /Prove QR/);
  await action(p, /Prove QR/, /Generate & Verify/);
  await btn(p, /Generate & Verify/).click();
  await p.getByText('VERIFIED (VALID)', { exact: true }).waitFor();
  await fit(p);
  await p.locator('#seal-json-input').fill('{}');
  assert.equal(await p.getByText('VERIFIED (VALID)', { exact: true }).count(), 0);
  await btn(p, /Governance,/).click();
  await fit(p);
  console.log(
    'Passed all mobile views, invalid input, allocation changes, stale card and proof removal',
  );
}
