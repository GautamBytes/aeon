import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const out = path.resolve(process.env.AEON_EVIDENCE || 'output/verification');
await mkdir(out, { recursive: true });
const port = Number(process.env.AEON_PORT || 3000);
const url = process.env.AEON_SITE || 'http://localhost:' + port;
const browser = await chromium.launch({ channel: process.env.AEON_CHANNEL || undefined });
const errors = [];
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 950 },
    reducedMotion: 'no-preference',
    ...(process.env.AEON_RECORD
      ? { recordVideo: { dir: out, size: { width: 1440, height: 950 } } }
      : {}),
  });
  p.setDefaultTimeout(45000);
  p.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => {
    await p.screenshot({
      path: path.join(out, name + '.png'),
      fullPage: true,
      animations: 'disabled',
    });
  };
  const checkWidth = async () =>
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const button = (name) => p.getByRole('button', { name }).first();
  const note = button(/Open Gautam/);
  const idle = async () =>
    assert.equal(
      await p.evaluate(
        () => document.getAnimations().filter((a) => a.playState === 'running').length,
      ),
      0,
    );
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(1000);
  await checkWidth();
  if (process.env.AEON_SITE) {
    await shot('home');
    await button(/Watch our story/).click();
    await p.waitForFunction(() => document.querySelector('video').currentTime > 0);
    await p.keyboard.press('Escape');
    await p.waitForFunction(
      () => document.querySelector('video').paused && !document.querySelector('dialog').open,
    );
    await button(/Create a vault/).click();
    assert.ok(p.url().endsWith('/vault/'));
    await p.goBack();
    await note.waitFor();
  }
  const target = p.locator('h1 em');
  const normal = await target.evaluate((e) => getComputedStyle(e).color);
  await target.hover();
  await p.waitForTimeout(350);
  assert.notEqual(await target.evaluate((e) => getComputedStyle(e).color), normal);
  const box = await note.boundingBox();
  assert.ok(box);
  const x = box.x + box.width * 0.45,
    y = box.y + box.height * 0.52;
  await p.mouse.move(x, y, { steps: 30 });
  await p.mouse.move(x + 150, y - 100, { steps: 30 });
  assert.ok(await note.evaluate((e) => e.style.getPropertyValue('--dx')));
  await p.mouse.move(x, y + 30, { steps: 25 });
  await p.mouse.click(x, y + 30);
  assert.ok(await p.locator('body>i[aria-hidden]').count());
  await p.getByRole('note').waitFor();
  await p.waitForTimeout(1400);
  await button(/close Gautam/i).click();
  await p.waitForTimeout(950);
  await button(/Create a vault/).click();
  await button(/Open Testnet vault/).waitFor();
  await button(/5 min/).click();
  assert.equal(await button(/5 min/).getAttribute('aria-pressed'), 'true');
  await button(/1 min/).click();
  await p.waitForTimeout(1100);
  await button(/Claim a share/).click();
  await p.waitForTimeout(1000);
  await button(/Guardian/).click();
  await p.waitForTimeout(1000);
  await button(/AEON home/).click();
  await p.waitForTimeout(800);
  await p.mouse.move(0, 0);
  await shot('desktop');
  await button(/Send the planet/).click();
  await p.getByText('right back at you!').waitFor();
  await p.waitForTimeout(750);
  await button(/Back to top/).click();
  await p.waitForFunction(() => scrollY === 0);
  await button(/Pause motion/).click();
  await p.waitForTimeout(250);
  await idle();
  await p.reload();
  await button(/Play motion/).waitFor();
  await idle();
  await button(/Play motion/).click();
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.waitForTimeout(100);
  await idle();
  await note.focus();
  await p.keyboard.press('Enter');
  await p.getByRole('note').waitFor();
  await idle();
  assert.equal(await p.locator('body>i[aria-hidden]').count(), 0);
  await p.keyboard.press('Enter');
  for (const width of [1024, 820, 768, 390, 320]) {
    await p.setViewportSize({ width, height: 844 });
    await checkWidth();
    if (width === 390) await shot('mobile');
    await note.click();
    await checkWidth();
    await button(/close Gautam/i).click();
    for (const [name, key] of [
      [/My vault/, 'owner'],
      [/Claim a share/, 'heir'],
      [/Guardian/, 'guardian'],
    ]) {
      await button(name).click();
      await checkWidth();
      if (width === 390) await shot(key + '-mobile');
    }
    await button(/AEON home/).click();
    console.log('No overflow', width);
  }
  if (!process.env.AEON_SITE) {
    await p.goto(url + '/study');
    await checkWidth();
    await p.getByRole('link', { name: 'My vault' }).click();
    await button(/Open Testnet vault/).waitFor();
    await checkWidth();
  }
  await p.goto(url + '/lab/');
  await p.getByText('Vault Contract Version', { exact: true }).waitFor();
  await checkWidth();
  await idle();
  assert.deepEqual(errors, []);
  await p.close();
  console.log(
    'Passed pointer, hover color, click burst, letter, keyboard, pause, reduced motion and lab checks.',
  );
} finally {
  await browser.close();
}
