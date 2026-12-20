import { chromium, webkit, firefox } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import axe from 'axe-core';
const url = (process.env.AEON_SITE || 'http://localhost:35446/aeon') + '/';
const dir = resolve(process.env.AEON_EVIDENCE || 'output/verification');
await mkdir(dir, { recursive: true });
for (const engine of process.argv.includes('--chromium')
  ? [chromium]
  : [chromium, webkit, firefox]) {
  const b = await engine.launch(
    engine === chromium && process.env.AEON_CHANNEL ? { channel: process.env.AEON_CHANNEL } : {},
  );
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const errors = [],
      forbidden = [];
    const shot = async (name) => {
      if (engine === chromium) await p.screenshot({ path: dir + '/' + name + '.png' });
    };
    p.setDefaultTimeout(90000);
    p.on('pageerror', (e) => {
      errors.push(e.name);
      console.log(e.message.slice(0, 100));
    });
    p.on('request', (r) => {
      if (r.url().includes('/api/') || r.url().includes('friendbot.stellar.org'))
        forbidden.push(new URL(r.url()).pathname);
    });
    p.on('response', (r) => {
      if (r.status() === 404) errors.push(new URL(r.url()).pathname);
    });
    const btn = (name) => p.getByRole('button', { name }).first();
    const fit = async () =>
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Overflow at ' + p.url(),
      );
    const audit = async (name) => {
      const checks = await p.evaluate(async (src) => {
        (0, eval)(src);
        return (
          await axe.run({
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((x) => [x.id, x.nodes.slice(0, 2).map((y) => y.target)]);
      }, axe.source);
      console.log(engine.name(), name, JSON.stringify(checks));
      assert.deepEqual(checks, []);
    };
    await p.goto(url);
    await btn(/Create a vault/).waitFor();
    await p.evaluate(() => document.fonts.ready);
    assert.equal(await p.locator('h1').count(), 1);
    for (const width of [320, 390, 768, 912, 1024, 1280, 1440]) {
      await p.setViewportSize({ width, height: width === 390 ? 844 : 950 });
      await fit();
      if (width === 390) {
        await shot('mobile-top');
        await p.evaluate(() => scrollTo(0, 620));
        await shot('mobile-middle');
        await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
        await shot('mobile-bottom');
        await p.evaluate(() => scrollTo(0, 0));
      }
    }
    await audit('home');
    await shot('home-desktop');
    await btn(/Watch our story/).click();
    await p.waitForFunction(() => document.querySelector('video').currentTime > 0);
    await p.locator('video').evaluate((v) => {
      v.pause();
      v.querySelector('track').track.mode = 'showing';
      v.currentTime = 54;
    });
    await p.waitForFunction(() => document.querySelector('track').track.activeCues?.length > 0);
    await shot('film');
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('dialog').open);
    for (const [route, marker] of [
      ['vault', 'When can heirs claim?'],
      ['claim', 'Read your card'],
      ['guardian', 'Give them more time.'],
      ['evidence', 'We shut down the site.'],
      ['try', 'How would you split it?'],
      ['recover', 'Find your envelope'],
      ['lab', 'Vault Contract Version'],
    ]) {
      await p.goto(url + route + '/');
      await p.getByText(marker, { exact: true }).first().waitFor();
      await p.evaluate(() => document.fonts.ready);
      for (const width of [1440, 390, 320]) {
        await p.setViewportSize({ width, height: 875 });
        await fit();
        if (width === 1440) await shot(route);
      }
      if (route !== 'evidence') await audit(route);
      if (route === 'evidence') {
        await p.locator('#next').click();
        assert.equal(await p.locator('#remaining').innerText(), '10 XLM');
      }
      if (route === 'try') {
        await btn(/90-second/).click();
        await btn(/Alex.*Open/).waitFor();
      }
      if (route === 'claim') {
        await p.locator('textarea').fill('{}');
        await btn(/Check card/).click();
        await p.getByRole('alert').first().waitFor();
      }
      if (route === 'lab') {
        await btn(/QR Studio/).click();
        await btn(/Generate Quantum/).click();
        await btn(/Prove QR/).click();
        await btn(/Generate & Verify/).click();
        await p.getByText('VERIFIED (VALID)', { exact: true }).waitFor();
        await p.getByText('PAIRING SIMULATION PASSED', { exact: true }).waitFor();
        await fit();
        console.log('Lab verified on Testnet');
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(forbidden, []);
    console.log('PASS', engine.name());
  } finally {
    await b.close();
  }
}
