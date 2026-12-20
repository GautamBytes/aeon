import { chromium } from 'playwright';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { isBackup, openBackup, unlockCard } from '../packages/sdk/src/protection.ts';
if (!process.argv.includes('--live')) {
  console.log(
    'Use --live to create a disposable Testnet vault, replace the plan and verify both browser and CLI payments.',
  );
  process.exit(0);
}
const dir = await mkdtemp(join(tmpdir(), 'aeon-locked-'));
const out = resolve(process.env.AEON_EVIDENCE || 'output/verification');
await mkdir(out, { recursive: true });
const port = process.env.AEON_PORT || '35333';
const hosted = process.env.AEON_SITE;
const url = hosted || 'http://localhost:' + port;
if (
  hosted &&
  ![
    'http://localhost:35443/aeon',
    'http://localhost:35446/aeon',
    'https://gautambytes.github.io/aeon',
  ].includes(hosted)
)
  throw Error('Unexpected Testnet site');
const traffic = [],
  events = [],
  errors = [],
  secrets = [];
const json = (text) => ({
  name: 'aeon.json',
  mimeType: 'application/json',
  buffer: Buffer.from(text),
});
const btn = (p, name) => p.getByRole('button', { name }).first();
const link = (p, name) => p.getByRole('link', { name }).first();
const content = async (l) => decodeURIComponent((await l.getAttribute('href')).split(',')[1]);
const act = async (p, button, next) => {
  await btn(p, button).click();
  await next.or(p.locator('main [role=alert]')).first().waitFor({ timeout: 150000 });
  if (await p.locator('main [role=alert]').count())
    throw Error((await p.locator('main [role=alert]').first().innerText()).slice(0, 155));
  console.log('Passed', String(button));
};
async function checkPrivate(p) {
  const stored = await p.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  assert.ok(
    !secrets.some((s) => stored.includes(s) || traffic.some((t) => t.includes(s))),
    'A private value appeared in storage or traffic',
  );
}
const shot = async (p, n) =>
  p.screenshot({
    path: join(out, n + '.png'),
    animations: 'disabled',
    fullPage: true,
    mask: [p.locator('article img, input[type=password], textarea, .aeon-lock code')],
  });
let b, server;
async function page(width = 1280) {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(hosted ? 120000 : 25000);
  p.on('pageerror', (e) => errors.push(e.name));
  p.on('request', (r) => traffic.push(r.url() + ' ' + (r.postData() || '')));
  p.on('response', async (r) => {
    if (r.url().endsWith('/api/estate') && r.ok()) {
      const d = await r.json().catch(() => null);
      if (d?.hash) events.push({ operation: r.request().postDataJSON().action, hash: d.hash });
    }
  });
  p.on('console', (m) => {
    if (m.type() === 'error') console.log('Browser error', m.text().slice(0, 96));
  });
  await p.goto(url + '/');
  return p;
}
async function prepare(p, replace) {
  const passphrase = randomBytes(24).toString('hex');
  secrets.push(passphrase);
  await p.getByLabel('Protect these cards').check();
  await p.getByLabel(/Also require/).check();
  await p.getByLabel('Owner backup passphrase').fill(passphrase);
  await p.getByLabel('Confirm backup passphrase').fill(passphrase);
  await act(p, /Prepare cards/, btn(p, replace ? /Replace all/ : /Seal on Testnet/));
  const backup = await content(link(p, /Save private backup|Save encrypted backup/));
  assert.ok(isBackup(backup));
  const { original } = await openBackup(backup, passphrase);
  const credentials = [];
  for (let n = 1; n <= 2; n++) {
    await btn(p, new RegExp('Show code ' + n)).click();
    const code = await p.locator('.aeon-lock code').innerText();
    await btn(p, new RegExp('Hide code ' + n)).click();
    const [download] = await Promise.all([
      p.waitForEvent('download'),
      btn(p, new RegExp('Save key ' + n)).click(),
    ]);
    const key = await readFile(await download.path(), 'utf8');
    credentials.push({ code, key });
    secrets.push(code, JSON.parse(key).key, JSON.parse(original[n - 1]).s);
  }
  assert.ok(!secrets.some((s) => backup.includes(s)));
  assert.ok(!(await p.content()).includes(JSON.parse(original[0]).s));
  await p.getByText('Rehearse backup recovery').click();
  await p.getByLabel('Check saved backup').setInputFiles(json(backup));
  await p.getByLabel('Backup passphrase', { exact: true }).fill('wrong');
  await btn(p, /Open backup/).click();
  await p.getByText(/Could not restore/).waitFor();
  await p.getByLabel('Backup passphrase', { exact: true }).fill(passphrase);
  await btn(p, /Open backup/).click();
  await p.getByText(/Backup rehearsal passed/).waitFor();
  await shot(p, 'protected-review');
  await act(
    p,
    replace ? /Replace all/ : /Seal on Testnet/,
    btn(p, /Enable passkey|Check in with passkey/),
  );
  for (let n = 1; n <= 2; n++) {
    const exported = await content(link(p, new RegExp('Save card ' + n)));
    const c = credentials[n - 1];
    c.text = exported;
    assert.ok((await unlockCard(exported, c.code, c.key)) === original[n - 1]);
    assert.ok(!secrets.some((s) => exported.includes(s)));
  }
  assert.ok(!(await p.content()).includes(JSON.parse(original[0]).s));
  await checkPrivate(p);
  console.log('Backup rehearsal and separate key files passed.');
  return { backup, credentials, passphrase, vault: JSON.parse(original[0]).vault };
}
async function enter(p, c, img) {
  await p
    .getByLabel('Card file')
    .setInputFiles(img ? { name: 'qr.png', mimeType: 'image/png', buffer: img } : json(c.text));
  await p.getByLabel('Unlock code').fill(c.code);
  await p.getByLabel('Matching key file').setInputFiles(json(c.key));
  await btn(p, /Unlock card/).click();
  await p.getByLabel('Unlock code').waitFor({ state: 'detached' });
  await checkPrivate(p);
}
try {
  if (!hosted) {
    assert.ok(
      !(await fetch(url).then(
        () => true,
        () => false,
      )),
      'Choose an unused port',
    );
    server = spawn(
      process.execPath,
      ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', port],
      { cwd: 'apps/web', stdio: 'inherit' },
    );
    for (let i = 0; i < 80; i++) {
      if (
        await fetch(url).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await wait(300);
    }
  }
  b = await chromium.launch({ channel: process.env.AEON_CHANNEL || undefined });
  const o = await page();
  await act(o, /Create a vault/, btn(o, /Open Testnet/));
  await btn(o, /20 sec/).click();
  await act(o, /Open Testnet/, btn(o, /Deposit test/));
  await o.getByLabel('Amount in XLM').fill('10');
  await act(o, /Deposit test/, btn(o, /Prepare cards/));
  const old = await prepare(o, false);
  const health = o.getByRole('region', { name: 'Storage health' });
  await health.getByText(/Check all five/).click();
  assert.equal(await health.locator('dd').count(), 5);
  assert.equal(
    await health
      .locator('dd')
      .filter({ hasText: /Live through/ })
      .count(),
    5,
  );
  console.log('All five storage lifetimes available.');
  await shot(o, 'storage');
  await o.getByText('Storage and continuity').click();
  await act(o, /Renew storage/, link(o, /Storage renewal/));
  await act(o, /Renew registry/, link(o, /Registry renewal/));
  await btn(o, /Refresh vault/).waitFor();
  await o.waitForFunction(() => !document.querySelector('article fieldset:disabled'));
  console.log('Vault and isolated registry renewals confirmed.');

  if (hosted) {
    const c = await o.context().newCDPSession(o);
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
    await act(o, /Enable passkey/, btn(o, /Check in with passkey/));
    await act(o, /Check in with passkey/, link(o, /Check-in/));
    if (!process.argv.includes('--skip-hold')) {
      const g = await page();
      await act(g, /Guardian/, btn(g, /Get guardian/));
      await act(g, /Get guardian/, g.locator('article code').first());
      const address = await g.locator('article code').first().innerText();
      await o.getByText('Timing and emergency guardian').click();
      await o.getByLabel('Guardian public address').fill(address);
      await act(o, /Assign guardian/, link(o, /Guardian assigned/));
      await g.getByLabel('Vault ID').fill(old.vault);
      await act(g, /Inspect vault/, btn(g, /Apply emergency/));
      await act(g, /Apply emergency/, g.getByText(/Hold active/));
      await act(o, /Refresh vault/, o.getByText(/Emergency hold · 300s/));
      await act(o, /Revoke guardian/, link(o, /Guardian removed/));
    }
    await o.waitForFunction(() => !document.querySelector('article fieldset:disabled'));
    await btn(o, /AEON home/).click();
    await btn(o, /Return to vault/).click();
    await btn(o, /Edit split/).waitFor();
    console.log('Confirmed owner check-in. Navigation retained the wallet.');
  } else {
    await o.reload();
    await act(o, /Resume vault/, btn(o, /Enable passkey/));
    await o.getByLabel('Restore private backup').setInputFiles(json(old.backup));
    await o.getByLabel('Backup passphrase', { exact: true }).fill(old.passphrase);
    await act(o, /Open backup/, link(o, /Save card 1/));
    assert.ok((await content(link(o, /Save card 1/))) === old.credentials[0].text);
    assert.equal(await btn(o, /Show code/).count(), 0);
    await checkPrivate(o);
    console.log('Restored original encrypted cards without exposing unlock codes');
  }
  await act(o, /Edit split/, btn(o, /Prepare cards/));
  const current = await prepare(o, true);
  assert.equal(current.vault, old.vault);
  await shot(o, 'sealed');
  const h = await page(390);
  await act(h, /I have a card/, btn(h, /Check card/));
  await enter(h, old.credentials[0]);
  await btn(h, /Check card/).click();
  await h.getByText(/does not match the plan sealed/).waitFor({ timeout: 70000 });
  console.log('Previous protected credential rejected after rotation');
  const heir = await page(390);
  await act(heir, /I have a card/, btn(heir, /Check card/));
  const image = await o
    .getByRole('img', { name: /Private QR/ })
    .first()
    .screenshot({ animations: 'disabled' });
  await enter(heir, current.credentials[0], image);
  await act(heir, /Check card/, heir.getByText(/Your share/));
  await shot(heir, 'verified');
  await btn(heir, /Claim test/).waitFor({ timeout: 90000 });
  await act(heir, /Claim test/, heir.getByText('Received 6 XLM'));
  const first = await link(heir, /View payout/).getAttribute('href');
  let result;
  if (hosted) {
    const bob = await page(390);
    await act(bob, /I have a card/, btn(bob, /Check card/));
    await enter(bob, current.credentials[1]);
    await act(bob, /Check card/, bob.getByText(/Your share/));
    await act(bob, /Rehearse without/, bob.getByText(/Simulation passed for 4 XLM/));
    await act(bob, /Claim test/, bob.getByText('Received 4 XLM'));
    result = { hash: (await link(bob, /View payout/).getAttribute('href')).split('/').pop() };
    await checkPrivate(bob);
    assert.ok(!traffic.some((t) => t.includes('/api/estate') || t.includes('/api/cards')));
    for (const href of await o
      .locator('a[href*="horizon-testnet.stellar.org/transactions/"]')
      .evaluateAll((as) => as.map((a) => a.href)))
      events.push({ hash: href.split('/').pop() });
  } else {
    const other = await page();
    await act(other, /Guardian/, btn(other, /Get guardian/));
    await act(other, /Get guardian/, other.locator('article code').first());
    const recipient = await other.locator('article code').first().innerText();
    const second = current.credentials[1];
    await writeFile(join(dir, 'card.json'), second.text, { mode: 0o600 });
    await writeFile(join(dir, 'key.json'), second.key, { mode: 0o600 });
    const cli = (submit) => {
      const r = spawnSync(
        process.execPath,
        [
          'packages/sdk/scripts/recover.ts',
          '--recipient',
          recipient,
          '--card',
          join(dir, 'card.json'),
          '--code-stdin',
          '--key-file',
          join(dir, 'key.json'),
          ...(submit ? ['--submit'] : []),
        ],
        { input: second.code, encoding: 'utf8', timeout: 150000 },
      );
      assert.ok(!secrets.some((s) => (r.stdout + r.stderr).includes(s)));
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout);
    };
    const quote = cli(false);
    assert.ok(!quote.submitted && quote.estimatedStroops === '40000000');
    result = cli(true);
    assert.equal(result.paidStroops, quote.estimatedStroops);
  }
  await btn(o, /Refresh vault/).click();
  await o.getByText('Claimed 100%').waitFor();
  await o.locator('article').getByText('0 XLM', { exact: true }).waitFor();
  for (const [url, amount] of [
    [first, '6.0000000'],
    ['https://horizon-testnet.stellar.org/transactions/' + result.hash, '4.0000000'],
  ]) {
    const data = await (await fetch(url + '/effects')).json();
    assert.ok(
      data._embedded.records.some((x) => x.type === 'account_credited' && x.amount === amount),
    );
    console.log('Verified', amount, url);
  }
  await checkPrivate(o);
  await checkPrivate(heir);
  assert.deepEqual(errors, []);
  await writeFile(
    join(out, 'settlement.json'),
    JSON.stringify({ vault: current.vault, events, first, second: result.hash }, null, 2),
  );
  console.log('Protected payouts settled. No credentials in observed requests or web storage.');
} finally {
  await b?.close();
  server?.kill();
  await rm(dir, { recursive: true, force: true });
}
