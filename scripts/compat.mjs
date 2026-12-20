import { chromium, firefox, webkit } from 'playwright';
import axe from 'axe-core';
import { createRequire } from 'node:module';
import { strict as assert } from 'node:assert';
import { writeFile, mkdir } from 'node:fs/promises';
const url = 'http://localhost:' + Number(process.env.AEON_PORT || 3000);
const out = process.env.AEON_EVIDENCE || 'output/verification';
await mkdir(out, { recursive: true });
const qr = createRequire(new URL('../apps/web/package.json', import.meta.url))('qrcode');
const marker = 'AEON-SYNTHETIC-QR-'.repeat(25);
const largePhoto = await qr.toBuffer(marker, { width: 1700, rendererOpts: { deflateLevel: 0 } });
assert.ok(largePhoto.length > 8_000_000 && largePhoto.length < 25_000_000);

async function drive(engine, channel) {
  const b = await engine.launch({ channel });
  const key = channel || engine.name(),
    report = { version: b.version(), pages: {}, errors: [], failures: [] };
  try {
    const p = await b.newPage({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
    p.setDefaultTimeout(18000);
    p.on('pageerror', (error) => report.errors.push(error.message.slice(0, 120)));
    await p.route('**/api/estate', (r) => {
      report.errors.push('Unexpected wallet request');
      return r.abort();
    });
    const btn = (name) => p.getByRole('button', { name }).first();
    async function scan(name) {
      await p.evaluate(() => document.fonts.ready);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      const violations = await p.evaluate(async (source) => {
        if (!window.axe) (0, eval)(source);
        const results = await window.axe.run({
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
          },
        });
        return results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => [n.target[0], n.failureSummary?.slice(0, 165)]),
        }));
      }, axe.source);
      report.pages[name] = { overflow, violations };
      if (overflow || violations.length) report.failures.push(name);
    }
    await p.goto(url);
    await btn(/Create a vault/).waitFor();
    await scan('home');
    await btn(/Create a vault/).click();
    await btn(/20 sec/).click();
    assert.equal(await btn(/20 sec/).getAttribute('aria-pressed'), 'true');
    await scan('owner');
    await p.setViewportSize({ width: 390, height: 844 });
    await btn(/Claim a share/).click();
    const upload = p.getByLabel('Card file');
    await upload.setInputFiles({name:'large.png',mimeType:'image/png',buffer:largePhoto});
    await p.waitForFunction(() => document.querySelector('textarea').value || document.querySelector('main [role=alert]'));
    assert.equal(await p.locator('textarea').inputValue(),marker);
    report.largePhotoBytes=largePhoto.length;
    await upload.setInputFiles({name:'too-large.json',mimeType:'application/json',buffer:Buffer.alloc(16385)});
    await p.getByText(/Choose one individual JSON card/).waitFor();
    assert.equal(await p.locator('textarea').inputValue(),'');
    await p.locator('textarea').fill('{}');
    await btn(/Check card/).click();
    await p.locator('main [role=alert]').waitFor();
    await scan('claim');
    await btn(/Guardian/).click();
    await scan('guardian');
    await p.goto(url + '/study');
    await btn(/Start trial/).waitFor();
    await scan('study');
    await p.goto(url + '/lab');
    await p.getByText('Vault Contract Version', { exact: true }).waitFor();
    await scan('vault');
    await btn(/QR Studio/).click();
    await btn(/Generate Quantum/).click();
    await btn(/Prove QR/).waitFor();
    await scan('cards');
    await btn(/Prove QR/).click();
    await btn(/Generate & Verify/).click();
    await p.getByText('VERIFIED (VALID)', { exact: true }).waitFor();
    await scan('proof');
    await p.locator('#seal-json-input').fill('{}');
    assert.equal(await p.getByText('VERIFIED (VALID)', { exact: true }).count(), 0);
    await btn(/Governance,/).click();
    await scan('governance');
    await p.route('**/api/deployment', (r) => r.abort('failed'), { times: 1 });
    await p.reload();
    await p.locator('.status-fail').first().waitFor();
    report.retryVisible = await btn(/retry|try again/i).isVisible();
    if (report.retryVisible) {
      await btn(/retry|try again/i).click();
      await p.getByText('Vault Contract Version', { exact: true }).waitFor();
    } else report.failures.push('network-retry');
    await interruptedDeposit(b, report);
  } catch (e) {
    report.errors.push(e.message.slice(0, 320));
  } finally {
    await b.close();
    await writeFile(out + '/' + key + '.json', JSON.stringify(report, null, 2));
    console.log(
      key,
      report.version,
      Object.keys(report.pages).length,
      report.failures,
      report.errors,
    );
    if (report.failures.length || report.errors.length) process.exitCode = 1;
  }
}
await Promise.all([
  drive(chromium, process.env.AEON_CHANNEL || 'chrome'),
  drive(firefox),
  drive(webkit),
]);

async function interruptedDeposit(browser, report) {
  const p = await browser.newPage({ viewport: { width: 390, height: 850 } });
  p.setDefaultTimeout(10000);
  const calls = [];
  const btn = (name) => p.getByRole('button', { name }).first();
  let balance = '0';
  await p.route('**/api/estate', async (route) => {
    const { action } = route.request().postDataJSON();
    calls.push(action);
    const send = (json) => route.fulfill({ json });
    if (action === 'account') return send({ address: 'local-test-owner' });
    if (action === 'create') return send({ vault: 'isolated-demo-vault', hash: '0'.repeat(64) });
    if (action === 'status') {
      await p.waitForTimeout(400);
      return send({ owner: 'local-test-owner', balance, root: '' });
    }
    if (action === 'deposit') {
      balance = '10';
      return route.abort('connectionreset');
    }
    return route.abort();
  });
  try {
    await p.goto(url);
    await btn(/Create a vault/).click();
    await btn(/Open Testnet vault/).click();
    await btn(/Deposit test/).click();
    await btn(/Check deposit status/).waitFor();
    assert.ok(await btn(/Deposit test/).isDisabled());
    await btn(/Check deposit status/).click();
    await btn(/Prepare cards/).waitFor();
    assert.deepEqual(calls, ['account', 'create', 'status', 'deposit', 'status']);
    report.interruptedDeposit = { mode: 'simulated connection loss at local API boundary', calls };
  } finally {
    await p.close();
  }
}
