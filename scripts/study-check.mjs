import { chromium, firefox, webkit } from 'playwright';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const out = path.resolve(process.env.AEON_EVIDENCE || 'output/verification');
const url = new URL('../apps/web/public/field-kit.html', import.meta.url).href;
await mkdir(out, { recursive: true });
for (const engine of [chromium, firefox, webkit]) {
  const browser = await engine.launch({
    channel: engine === chromium ? process.env.AEON_CHANNEL : undefined,
  });
  const p = await browser.newPage({ viewport: { width: 1330, height: 990 } });
  const network = [],
    errors = [];
  p.setDefaultTimeout(9000);
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url());
  });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  const loc = (id) => p.locator('#' + id);
  const click = (id) => loc(id).click();
  const select = async (kind, slot) => {
    await loc('kind').selectOption(kind);
    await loc('slot').selectOption(slot);
  };
  const capture = async () => {
    const [dl] = await Promise.all([p.waitForEvent('download'), click('export')]);
    const stream = await dl.createReadStream();
    let data = '';
    for await (const ch of stream) data += ch.toString();
    return JSON.parse(data);
  };
  const put = async (bundle) => {
    await loc('import').setInputFiles({
      name: 'test.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(bundle)),
    });
  };
  async function fill(kind, slot, answers, assist = false) {
    await select(kind, slot);
    await click('start');
    assert.ok(await loc('kind').isDisabled());
    if (assist) {
      await click('help');
      await click('wait');
      assert.ok(await loc('finish').isDisabled());
      await p.waitForTimeout(650);
      await click('wait');
    }
    const inputs = loc('questions').locator('select');
    assert.equal(await inputs.count(), answers.length);
    for (let i = 0; i < answers.length; i++)
      await inputs.nth(i).selectOption({ index: answers[i] });
    await click('finish');
    await loc('start').waitFor();
  }
  try {
    await p.goto(url);
    assert.equal(await loc('countP').innerText(), '0 / 2');
    if (engine === chromium)
      await p.screenshot({ path: path.join(out, 'practice.png'), fullPage: true });
    await click('human');
    assert.ok(await loc('start').isDisabled());
    await loc('agree').check();
    await click('start');
    await click('cancel');
    assert.ok(await loc('start').isDisabled());
    assert.ok(await loc('export').isDisabled());
    await select('holder', 'H1');
    await loc('agree').check();
    await loc('slot').selectOption('H2');
    assert.ok(await loc('start').isDisabled());
    await loc('agree').check();
    await click('start');
    for (const sel of await loc('questions').locator('select').all())
      await sel.selectOption({ index: 1 });
    await click('finish');
    await loc('start').waitFor();
    assert.ok(await loc('start').isDisabled());
    assert.match(await loc('result').innerText(), /Internal only/);
    await p.getByText('Load or clear records').click();
    await click('erase');
    assert.equal(await loc('countH').innerText(), '0 / 5');
    await p.getByText('Load or clear records').click();
    await click('practice');
    for (let i = 1; i <= 5; i++) await fill('holder', 'H' + i, [1, 1, 3, 2, 1, 1]);
    for (const i of ['1', '2']) await fill('developer', 'D' + i, [1, 1, 1, 1, 1]);
    await fill('owner', 'A', [1, 1, 1, 1, 1]);
    await fill('heir', 'A', [1, 1, 1, 1, 1]);
    await fill('owner', 'B', [1, 1, 1, 1, 1]);
    await fill('heir', 'B', [1, 1, 1, 1, 1], true);
    const bad = await capture();
    assert.equal(bad.records.length, 11);
    assert.equal(bad.records.at(-1).assists, 1);
    assert.ok(bad.records.at(-1).wait >= 1);
    assert.match(await loc('result').innerText(), /completing unaided: 1\/2/);
    assert.match(await loc('result').innerText(), /Review failed/);
    await click('human');
    assert.equal(await loc('log').locator('li').count(), 0);
    await p.getByText('Load or clear records').click();
    await put(bad);
    await p.getByText(/File rejected/).waitFor();
    assert.ok(await loc('export').isDisabled());
    await click('practice');
    await put(bad);
    await p.getByText(/File rejected/).waitFor();
    assert.equal(await loc('log').locator('li').count(), 11);
    await click('erase');
    bad.records.at(-1).assists = 0;
    await put(bad);
    await p.getByText(/Loaded 11/).waitFor();
    assert.match(await loc('result').innerText(), /Both pairs met/);
    await click('erase');
    bad.records.at(-1).answers.receipt = 'No';
    await put(bad);
    await p.getByText(/Loaded 11/).waitFor();
    assert.match(await loc('result').innerText(), /completing unaided: 1\/2/);
    await click('erase');
    bad.records[0].name = 'unexpected';
    await put(bad);
    await p.getByText(/File rejected/).waitFor();
    assert.equal(await loc('log').locator('li').count(), 0);
    await click('human');
    await loc('kind').selectOption('holder');
    if (engine === chromium)
      await p.screenshot({ path: path.join(out, 'empty.png'), fullPage: true });
    const issues = await p.evaluate(async (source) => {
      (0, eval)(source);
      return (
        await window.axe.run({
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
      ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
    }, axe.source);
    assert.deepEqual(issues, []);
    await p.setViewportSize({ width: 360, height: 820 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log(
      engine.name(),
      browser.version(),
      'PASS: practice workflow, consent reset, import/export, duplicates, mode separation, missing receipt, assistance, timer, mobile, accessibility and offline checks. No human data.',
    );
  } finally {
    await browser.close();
  }
}
