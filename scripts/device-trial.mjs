import { chromium, webkit, devices } from 'playwright';
import { strict as assert } from 'node:assert';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm, chmod } from 'node:fs/promises';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';

if (!process.argv.includes('--live')) {
  console.log(
    'Run with --live only for authorized public Testnet verification. Needs qpdf, pdftoppm, Chromium and WebKit. Set AEON_EVIDENCE for receipts. Optional AEON_PRIVATE_OUT must be a NEW directory outside source for a disposable unclaimed card. Never publish that directory.',
  );
  process.exit(0);
}
const port = Number(process.env.AEON_PORT || 36223);
const url = 'http://localhost:' + port;
const out = path.resolve(process.env.AEON_EVIDENCE || 'output/verification');
const privateOut = process.env.AEON_PRIVATE_OUT && path.resolve(process.env.AEON_PRIVATE_OUT);
if (privateOut) {
  assert.ok(
    !privateOut.startsWith(process.cwd() + path.sep) &&
      !privateOut.startsWith(out + path.sep) &&
      privateOut !== out &&
      privateOut !== process.cwd(),
  );
  await mkdir(privateOut, { mode: 0o700 });
}
for (const binary of ['qpdf', 'pdftoppm']) execFileSync('which', [binary]);
await mkdir(out, { recursive: true });
const temp = await mkdtemp(path.join(os.tmpdir(), 'aeon-paper-'));
let server, browser, phone;
const result = { network: 'testnet', receipts: [], qr: [] };
const button = (p, name) => p.getByRole('button', { name }).first();
const alert = (p) => p.locator('main [role=alert]');
async function ready(p, l) {
  await l.or(alert(p)).first().waitFor({ timeout: 115000 });
  if (await alert(p).count()) throw Error((await alert(p).first().innerText()).slice(0, 170));
}
async function step(p, from, to) {
  await button(p, from).click();
  await ready(p, button(p, to));
  console.log('Passed', String(from));
}
async function start() {
  assert.equal(
    await fetch(url).then(
      () => true,
      () => false,
    ),
    false,
    'Choose a free port',
  );
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', String(port)],
    { cwd: 'apps/web', stdio: 'ignore' },
  );
  for (let n = 0; n < 100; n++) {
    if (server.exitCode !== null) throw Error('Production server exited');
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await wait(200);
  }
  throw Error('Server not ready');
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode) return;
  const exited = once(server, 'exit');
  server.kill();
  await exited;
}
async function record(p) {
  p.setDefaultTimeout(70000);
  p.on('response', async (res) => {
    if (res.url() !== url + '/api/estate' || !res.ok()) return;
    const data = await res.json();
    if (data.hash)
      result.receipts.push({ action: res.request().postDataJSON().action, hash: data.hash });
  });
}
async function netCredit(hash, recipient) {
  for (let i = 0; i < 12; i++) {
    const res = await fetch(
      'https://horizon-testnet.stellar.org/transactions/' + hash + '/effects',
    );
    if (res.ok) {
      const credit = (await res.json())._embedded.records.find(
        (e) =>
          e.type === 'account_credited' &&
          e.account === recipient &&
          e.asset_type === 'native' &&
          e.amount === '6.0000000',
      );
      if (credit) return credit.amount;
    }
    await wait(1700);
  }
  throw Error('Credit not independently confirmed');
}
try {
  await start();
  browser = await chromium.launch({ channel: process.env.AEON_CHANNEL || undefined });
  const owner = await browser.newPage({
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 900 },
  });
  await record(owner);
  const cdp = await owner.context().newCDPSession(owner);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await owner.goto(url);
  await step(owner, /Create a vault/, /Open Testnet/);
  await button(owner, /20 sec/).click();
  await step(owner, /Open Testnet/, /Deposit test/);
  let submissions = 0;
  await owner.route('**/api/estate', async (route) => {
    const action = route.request().postDataJSON().action;
    if (action !== 'deposit') return route.continue();
    submissions++;
    const res = await route.fetch({ timeout: 110000, maxRetries: 0 });
    if (!res.ok()) return route.fulfill({ response: res });
    const receipt = await res.json();
    result.receipts.push({ action, hash: receipt.hash });
    console.log('Confirmed deposit, withholding the response from the browser');
    return route.abort('connectionreset');
  });
  await button(owner, /Deposit test/).click();
  await button(owner, /Check deposit status/).waitFor();
  assert.ok(await button(owner, /Deposit test/).isDisabled());
  await step(owner, /Check deposit status/, /Prepare cards/);
  assert.equal(submissions, 1);
  result.depositRequests = submissions;
  await owner.unroute('**/api/estate');
  await step(owner, /Prepare cards/, /Seal on Testnet/);
  await step(owner, /Seal on Testnet/, /Enable passkey/);
  await step(owner, /Enable passkey/, /Check in with passkey/);
  const status = owner.waitForResponse(
    (r) =>
      r.url().endsWith('/api/estate') && r.request().postDataJSON().action === 'status' && r.ok(),
  );
  await button(owner, /Check in with passkey/).click();
  await ready(owner, owner.getByRole('link', { name: /Check-in/ }));
  const confirmed = await (await status).json();
  assert.equal(confirmed.heartbeatNonce, 1);
  assert.equal(confirmed.enrolled, true);
  result.virtualPasskey = true;
  console.log('Virtual passkey verified');
  const cards = await Promise.all(
    [1, 2].map(async (i) =>
      decodeURIComponent(
        (await owner.getByRole('link', { name: 'Save card ' + i }).getAttribute('href')).split(
          ',',
        )[1],
      ),
    ),
  );
  const vault = JSON.parse(cards[0]).vault;
  result.vault = vault;
  await owner
    .locator('article img')
    .evaluateAll((list) => Promise.all(list.map((i) => i.decode())));
  const pdf = path.join(temp, 'cards.pdf');
  await owner.pdf({ path: pdf, format: 'A4', printBackground: true });
  assert.equal(execFileSync('qpdf', ['--show-npages', pdf]).toString().trim(), '2');
  result.pages = 2;
  if (privateOut) {
    const spare = path.join(privateOut, 'AEON-TESTNET-ONLY.pdf');
    execFileSync('qpdf', ['--empty', '--pages', pdf, '2', '--', spare]);
    await chmod(spare, 0o600);
  }
  await stop();
  await start();
  await owner.reload();
  await button(owner, /Resume vault/).click();
  await alert(owner).waitFor();
  assert.match(await alert(owner).innerText(), /original owner wallet|expired disposable/i);
  result.expiredOwnerBlocked = true;
  console.log(
    'Cold restart verified. Disposable owner cannot regain signing authority from public ID',
  );
  await browser.close();
  browser = null;
  phone = await webkit.launch();
  const heir = await phone.newPage({ ...devices['iPhone 13'], reducedMotion: 'reduce' });
  await record(heir);
  await heir.goto(url);
  await step(heir, /I have a card/, /Check card/);
  for (const [page, dpi, gray] of [
    [2, 180, true],
    [1, 105, true],
    [1, 200, false],
  ]) {
    const src = page === 2 && privateOut ? path.join(privateOut, 'AEON-TESTNET-ONLY.pdf') : pdf;
    const n = src === pdf ? String(page) : '1';
    const prefix = path.join(temp, 'raster-' + page + '-' + dpi);
    execFileSync('pdftoppm', [
      '-r',
      String(dpi),
      '-f',
      n,
      '-l',
      n,
      '-singlefile',
      ...(gray ? ['-gray'] : []),
      '-png',
      src,
      prefix,
    ]);
    await heir.locator('textarea').fill('');
    await heir.getByLabel('Card file').setInputFiles(prefix + '.png');
    await heir.waitForFunction(
      () => document.querySelector('textarea').value || document.querySelector('main [role=alert]'),
    );
    const match = (await heir.locator('textarea').inputValue()) === cards[page - 1];
    result.qr.push({ page, dpi, gray, match });
    console.log('QR round trip', page, dpi, gray, match);
    if (dpi >= 180) assert.ok(match, 'Card failed at standard print resolution');
  }
  await heir.context().setOffline(true);
  await button(heir, /Check card/).click();
  await alert(heir).waitFor();
  assert.ok((await heir.locator('textarea').inputValue()) === cards[0]);
  result.cardPreservedOffline = true;
  await heir.context().setOffline(false);
  await button(heir, /Check card/).click();
  await ready(heir, heir.getByText(/Your share/));
  await ready(heir, button(heir, /Rehearse without/));
  await button(heir, /Rehearse without/).click();
  await ready(heir, heir.getByText(/Simulation passed for 6 XLM/));
  const recipient = await heir.locator('details code').textContent();
  await button(heir, /Claim test/).click();
  await ready(heir, heir.getByText('Received 6 XLM'));
  const link = await heir.getByRole('link', { name: /View payout/ }).getAttribute('href');
  const hash = link.split('/').pop();
  assert.match(hash, /^[0-9a-f]{64}$/);
  result.credit = await netCredit(hash, recipient);
  result.claimHash = hash;
  await heir.screenshot({ path: path.join(out, 'mobile-credit.png'), fullPage: true });
  await button(heir, /Check another/).click();
  await heir.locator('textarea').fill(cards[1]);
  await button(heir, /Check card/).click();
  await ready(heir, heir.getByText(/Expected payout .*4 XLM/));
  result.spareVerified = true;
  console.log(
    'Testnet credit confirmed, independent second share verified and left unclaimed',
    hash,
  );
} finally {
  await writeFile(path.join(out, 'device-run.json'), JSON.stringify(result, null, 2));
  await phone?.close();
  await browser?.close();
  await stop();
  await rm(temp, { force: true, recursive: true });
}
