import { chromium, webkit, firefox } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
const ci = process.argv.includes('--chromium');
const live = process.argv.includes('--live');
const url = pathToFileURL(resolve('apps/web/public/portable/try.html')).href;
for (const engine of live || ci ? [chromium] : [chromium, firefox, webkit]) {
  const b = await engine.launch(engine === chromium && !ci ? { channel: 'chrome' } : {});
  const start = Date.now(),
    p = await b.newPage({ viewport: { width: 1330, height: 864 }, acceptDownloads: false });
  const log = (...x) => console.log(engine.name(), Math.round((Date.now() - start) / 1000), ...x);
  const hosts = new Set(),
    errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.name);
    log('Runtime error', e.message.slice(0, 125));
  });
  p.on('console', (m) => {
    if (m.type() === 'error') log('Browser', m.text().slice(0, 115));
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) hosts.add(new URL(r.url()).host);
  });
  const shot = async (n) => {
    if (engine === chromium && process.env.AEON_EVIDENCE)
      await p.screenshot({
        path: process.env.AEON_EVIDENCE + '/' + n + '.png',
        fullPage: true,
        animations: 'disabled',
      });
  };
  const btn = (name) => p.getByRole('button', { name }).first();
  async function step(re) {
    const target = btn(re);
    await target.or(p.getByRole('alert')).first().waitFor({ timeout: 180000 });
    if (await p.getByRole('alert').count())
      throw Error((await p.getByRole('alert').innerText()).slice(0, 200));
    await target.click({ timeout: 4000 });
    log(String(re));
  }
  try {
    await p.goto(url);
    await btn(/90-second/).waitFor({ timeout: 5000 });
    await p.evaluate(() => document.fonts.ready);
    await shot('opening');
    for (const width of [320, 375, 768, 1280]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'overflow ' + width,
      );
      if (width === 375) await shot('mobile');
    }
    if (!live) {
      await p.route('https://friendbot.stellar.org/**', (route) => route.abort());
      await btn(/Run on Stellar/).click();
      await btn(/Leave live setup/).waitFor();
      assert.deepEqual([...hosts], ['friendbot.stellar.org']);
      hosts.clear();
      await btn(/Leave live setup/).click();
      assert.ok(await p.getByText('Offline simulation', { exact: true }).isVisible());
      await p.reload();
    }
    const protectedMode = live && process.argv.includes('--protected');
    const codes = [];
    if (protectedMode) await p.getByLabel('Protect these cards').check();
    async function unlock(i) {
      if (!protectedMode) return;
      assert.equal(await p.locator('.aeon-lock code').count(), 0);
      await p.getByLabel('Unlock code').fill(codes[1 - i]);
      await btn(/Unlock card/).click();
      await p.getByText(/Could not unlock/).waitFor({ timeout: 5000 });
      await p.getByLabel('Unlock code').fill(codes[i]);
      await btn(/Unlock card/).click();
      log('Crossed codes refused. Matching code accepted.');
    }
    await step(live ? /Run on Stellar/ : /90-second/);
    if (protectedMode) {
      for (const n of [1, 2]) {
        await step(new RegExp('Show code ' + n));
        codes.push(await p.locator('.aeon-lock code').innerText());
        await step(new RegExp('Hide code ' + n));
      }
      assert.notEqual(codes[0], codes[1]);
      await shot('protected');
    }
    await step(/Alex.*Open/);
    await unlock(0);
    await step(live ? /Claim 6 XLM/ : /Simulate 6 XLM/);
    await step(/Alex.*Try again/);
    await unlock(0);
    await p.getByText(/Already claimed/).waitFor({ timeout: 45000 });
    await shot('replay');
    await step(/Sam.*Open/);
    await unlock(1);
    await step(live ? /Claim 4 XLM/ : /Simulate 4 XLM/);
    await p.locator('.success,.notice[role=alert]').first().waitFor({ timeout: 95000 });
    assert.equal(await p.getByRole('alert').count(), 0);
    assert.equal(await p.locator('.success').count(), 1);
    await shot('complete');
    const receipts = await p.locator('.receipts a').evaluateAll((as) => as.map((a) => a.href));
    assert.equal(receipts.length, live ? 5 : 0);
    log('settled', receipts);
    assert.deepEqual(errors, []);
    assert.ok(
      [...hosts].every(
        (h) =>
          live &&
          [
            'friendbot.stellar.org',
            'soroban-testnet.stellar.org',
            'horizon-testnet.stellar.org',
          ].includes(h),
      ),
    );
    if (live)
      for (const [i, amount] of ['6.0000000', '4.0000000'].entries()) {
        const r = await fetch(receipts[i + 3] + '/effects');
        assert.ok(r.ok);
        const rows = (await r.json())._embedded.records;
        assert.ok(rows.some((x) => x.type === 'account_credited' && x.amount === amount));
        log('Horizon credit', amount);
      }
  } catch (e) {
    log('status', await p.locator('.working,.notice').allTextContents());
    throw e;
  } finally {
    await b.close();
  }
}
