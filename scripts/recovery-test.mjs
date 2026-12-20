import { chromium, firefox, webkit } from 'playwright';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const requireWeb = createRequire(resolve('apps/web/package.json'));
const qr = requireWeb('qrcode');
import { protectCards, unlockCard } from '../packages/sdk/src/protection.ts';
const locked = process.argv.includes('--protected');
const unlocks = new Map();
const live = process.argv.includes('--live');
const files = resolve('apps/web/public/portable');
const out = resolve(process.env.AEON_EVIDENCE ?? 'output/verification');
await mkdir(out, { recursive: true });
const scratch = await mkdtemp(join(tmpdir(), 'aeon-recovery-'));
const capture = async (p, key) =>
  p.screenshot({ path: join(out, key + '.png'), fullPage: true, animations: 'disabled' });
const launch = () =>
  chromium.launch(process.argv.includes('--chromium') ? {} : { channel: 'chrome' });
const btn = (p, re) => p.getByRole('button', { name: re });
async function click(p, re) {
  await btn(p, re).or(p.getByRole('alert')).first().waitFor({ timeout: 155000 });
  if (await p.getByRole('alert').count())
    throw Error((await p.getByRole('alert').innerText()).slice(0, 155));
  await btn(p, re).click();
  console.log('Selected', String(re));
}
async function load(p, file) {
  await p.getByLabel('Private card').setInputFiles(file);
  await p.getByText(/Card loaded/).waitFor({ timeout: 12000 });
}
async function download(p, pattern, filename) {
  const [d] = await Promise.all([
    p.waitForEvent('download'),
    p.getByRole('link', { name: pattern }).click(),
  ]);
  await d.saveAs(join(scratch, filename));
}
async function handoff() {
  const server = createServer(async (req, res) => {
    if (!['/try.html', '/recover.html'].includes(req.url)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(await readFile(join(files, req.url.slice(1))));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const b = await launch();
  try {
    const p = await b.newPage();
    await p.goto('http://127.0.0.1:' + server.address().port + '/try.html');
    await download(p, /Save the recovery kit/, 'kit.html');
    await p.getByRole('slider').press('ArrowLeft');
    if (locked) {
      await p.getByLabel('Protect these cards').check();
      await p.getByLabel(/Also require/).check();
    }
    await click(p, /Run on Stellar/);
    await p
      .getByRole('link', { name: /Save Alex/ })
      .or(p.getByRole('alert'))
      .first()
      .waitFor({ timeout: 160000 });
    if (await p.getByRole('alert').count()) throw Error(await p.getByRole('alert').innerText());
    await download(p, /Save Alex/, 'first.json');
    await download(p, /Save Sam/, 'second.json');
    if (locked) {
      for (const [n, name] of [
        [1, 'first.json'],
        [2, 'second.json'],
      ]) {
        await btn(p, new RegExp('Show code ' + n)).click();
        const code = await p.locator('.aeon-lock code').innerText();
        await btn(p, new RegExp('Hide code ' + n)).click();
        const [download] = await Promise.all([
          p.waitForEvent('download'),
          btn(p, new RegExp('Save key ' + n)).click(),
        ]);
        const keyFile = await readFile(await download.path(), 'utf8');
        const text = await readFile(join(scratch, name), 'utf8');
        assert.ok(!text.includes(code) && !text.includes(JSON.parse(keyFile).key));
        unlocks.set(name, { code, keyFile });
      }
      assert.notEqual(unlocks.get('first.json').code, unlocks.get('second.json').code);
      console.log('Two individually protected cards downloaded.');
    }
    console.log('Cards saved. Split 55/45.');
  } finally {
    await b.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    assert.ok(!server.listening);
    console.log('Origin stopped. Original browser closed.');
  }
}
async function exercise(engine, file, expected, spent = false) {
  const b = engine === chromium ? await launch() : await engine.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1240, height: 860 }, acceptDownloads: true });
    const requests = [],
      failures = [];
    p.on('pageerror', (e) => failures.push(e.name));
    p.on('console', (m) => {
      if (m.type() === 'error') console.log('Console', m.text().slice(0, 110));
    });
    let secrets = [];
    await p.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (['file:', 'data:', 'blob:'].includes(url.protocol)) return route.continue();
      requests.push(url.host);
      if (
        !live ||
        ![
          'soroban-testnet.stellar.org',
          'friendbot.stellar.org',
          'horizon-testnet.stellar.org',
        ].includes(url.host) ||
        secrets.some((s) => (req.postData() || '').includes(s) || req.url().includes(s))
      ) {
        failures.push('Unexpected outbound request');
        return route.abort();
      }
      return route.continue();
    });
    await p.goto(pathToFileURL(join(scratch, 'kit.html')).href);
    await p.getByLabel('Private card').waitFor({ timeout: 7000 });
    await p.evaluate(() => document.fonts.ready);
    if (engine === chromium && !spent) await capture(p, 'recovery');
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 852 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (engine === chromium && width === 390 && !spent) await capture(p, 'recovery-phone');
    }
    const text = await readFile(join(scratch, file), 'utf8');
    const credentials = unlocks.get(file);
    const plain = locked ? await unlockCard(text, credentials.code, credentials.keyFile) : text;
    const card = JSON.parse(plain);
    secrets = [card.s, card.c];
    if (locked) secrets.push(credentials.code, JSON.parse(credentials.keyFile).key);
    const asJSON = (buffer) => ({
      name: 'card.json',
      mimeType: 'application/json',
      buffer: Buffer.from(buffer),
    });
    await p.getByLabel('Private card').setInputFiles(asJSON('not a card'));
    await p.getByRole('alert').waitFor();
    assert.ok(await btn(p, /Verify offline/).isDisabled());
    await load(p, asJSON(JSON.stringify({ ...card, b: card.b - 1 })));
    await click(p, /Verify offline/);
    await p.getByRole('alert').waitFor();
    let active;
    if (live && process.argv.includes('--existing') && file === 'second.json') {
      const { Keypair } = requireWeb('@stellar/stellar-sdk/base');
      const { fundFriendbot } = await import('../packages/sdk/src/index.ts');
      active = Keypair.random().publicKey();
      await fundFriendbot(active);
      await p.getByLabel('My active Testnet address').check();
      await p.getByLabel('Recipient G address').fill(active);
      console.log('Selected separate funded Testnet destination');
    }
    const image = await qr.toBuffer(text, { width: 1060, margin: 5 });
    const useImage = file === 'second.json' || !live;
    const material = useImage
      ? { name: 'photo.png', mimeType: 'image/png', buffer: image }
      : asJSON(text);
    if (locked) {
      await p.getByLabel('Private card').setInputFiles(material);
      await p.getByLabel('Unlock code').waitFor({ timeout: 15000 });
      await p.getByLabel('Unlock code').fill('invalid');
      assert.ok(await btn(p, /Unlock card/).isDisabled());
      await p.getByLabel('Matching key file').setInputFiles(asJSON(credentials.keyFile));
      await btn(p, /Unlock card/).click();
      await p.getByText(/Could not unlock/).waitFor({ timeout: 5000 });
      await p.getByLabel('Unlock code').fill(credentials.code);
      await btn(p, /Unlock card/).click();
      await p.getByLabel('Unlock code').waitFor({ state: 'detached', timeout: 8000 });
      console.log('Wrong code blocked. Correct key and code opened locally.');
    } else await load(p, material);
    await click(p, /Verify offline/);
    await btn(p, /Check on Stellar/)
      .or(p.getByRole('alert'))
      .first()
      .waitFor({ timeout: 30000 });
    assert.ok(await btn(p, /Check on Stellar/).count(), 'Offline proof not verified');
    assert.equal(requests.length, 0);
    console.log(
      engine.name(),
      'Offline proof verified, zero external requests, tampered and malformed cards refused.',
    );
    if (!live) {
      assert.deepEqual(failures, []);
      return;
    }
    const recipient = await p.locator('code.address').first().textContent();
    if (active) assert.equal(recipient, active);
    await click(p, /Check on Stellar/);
    await p
      .locator('.success,.notice,button.primary')
      .filter({ hasText: /Already claimed|Claim [0-9]|confirmed|failed|unavailable/i })
      .or(btn(p, /Refresh timer/))
      .first()
      .waitFor({ timeout: 110000 });
    if (spent) {
      await p.getByText(/Already claimed\./).waitFor({ timeout: 3000 });
      assert.equal(await btn(p, /Claim [0-9]/).count(), 0);
      console.log('Fresh browser detected spent card');
      await capture(p, 'spent');
    } else {
      if (await btn(p, /Refresh timer/).count()) {
        await p.waitForTimeout(11000);
        await click(p, /Refresh timer/);
      }
      await btn(p, /Claim [0-9]/).waitFor({ timeout: 30000 });
      assert.ok((await btn(p, /Claim [0-9]/).textContent()).includes(expected));
      await capture(p, 'review-' + card.i);
      await click(p, /Claim [0-9]/);
      const link = p.getByRole('link', { name: /View payment/ });
      await link.or(p.getByRole('alert')).first().waitFor({ timeout: 130000 });
      if (await p.getByRole('alert').count()) throw Error(await p.getByRole('alert').innerText());
      const tx = await link.getAttribute('href');
      assert.match(tx, /^https:\/\/horizon-testnet\.stellar\.org\/transactions\/[0-9a-f]{64}$/);
      const res = await fetch(tx + '/effects');
      const effects = (await res.json())._embedded.records;
      assert.ok(
        effects.some(
          (x) =>
            x.type === 'account_credited' &&
            x.account === recipient &&
            x.amount === Number(expected).toFixed(7),
        ),
      );
      await download(p, /Save public receipt/, 'receipt.json');
      const receipt = JSON.parse(await readFile(join(scratch, 'receipt.json'), 'utf8'));
      assert.equal(receipt.recipient, recipient);
      assert.equal(receipt.amountXLM, expected);
      assert.ok(tx.endsWith(receipt.transaction));
      await writeFile(
        join(out, 'payment-' + card.i + '.json'),
        JSON.stringify({ ...receipt, vault: card.vault }, null, 2),
      );
      console.log('Horizon credit verified', expected, tx);
      await capture(p, 'paid-' + card.i);
    }
    assert.deepEqual(failures, []);
  } finally {
    await b.close();
  }
}
try {
  if (live) {
    await handoff();
    await exercise(chromium, 'first.json', '5.5');
    await exercise(chromium, 'first.json', '5.5', true);
    await exercise(firefox, 'second.json', '4.5');
    const { rpc } = requireWeb('@stellar/stellar-sdk');
    const { TESTNET_RPC_URL, simulateRead } = await import('../packages/sdk/src/index.ts');
    const result = JSON.parse(await readFile(join(out, 'payment-1.json'), 'utf8'));
    const server = new rpc.Server(TESTNET_RPC_URL);
    const read = (method) => simulateRead(server, result.recipient, result.vault, method);
    assert.equal((await read('get_config')).claimed_bps, 10000);
    assert.equal(await read('total_estate_value'), 0n);
    console.log('100% paid. Vault balance verified at zero.');
  } else {
    const { generateBeneficiaryPlan, compactQrPayloadFromSeal, terminateProver } = await import(
      '../packages/sdk/src/index.ts'
    );
    const plan = await generateBeneficiaryPlan([{ label: 'test', shareBps: 10000 }]);
    const { contracts } = JSON.parse(await readFile('deployments/testnet-latest.json', 'utf8'));
    const stub = { ...compactQrPayloadFromSeal(plan.seals[0]), vault: contracts.aeonVault };
    let text = JSON.stringify(stub);
    if (locked) {
      const [protectedCard] = await protectCards([text], true);
      unlocks.set('stub.json', protectedCard);
      text = protectedCard.text;
    }
    await writeFile(join(scratch, 'stub.json'), text);
    await writeFile(join(scratch, 'kit.html'), await readFile(join(files, 'recover.html')));
    await terminateProver();
    for (const engine of process.argv.includes('--chromium')
      ? [chromium]
      : [chromium, webkit, firefox])
      await exercise(engine, 'stub.json', '0');
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
