import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const load = async (file) =>
  JSON.parse(
    await readFile(new URL('../docs/evidence/' + file + '.json', import.meta.url), 'utf8'),
  );
const [first, second, g] = await Promise.all(['payout', 'second', 'guardian'].map(load));
assert.equal(first.vault, second.vault);
const flows = [
  [
    'Two heirs',
    ['Create', 'Deposit', 'Seal', 'Heartbeat', 'First claim', 'Second claim'],
    [...first.receipts, first.tx.split('/').pop(), second.tx.split('/').pop()],
  ],
  [
    'Replacement',
    ['Create', 'Deposit', 'Seal', 'Appoint', 'Hold', 'Revoke', 'Renew', 'Reseal', 'CLI claim'],
    [...g.receipts, g.result.hash],
  ],
];
const rows = ['trial,action,ledger,fee_stroops,receipt'];
for (const [trial, names, hashes] of flows) {
  assert.equal(names.length, hashes.length);
  let total = 0;
  for (const [i, hash] of hashes.entries()) {
    assert.match(hash, /^[0-9a-f]{64}$/);
    const url = 'https://horizon-testnet.stellar.org/transactions/' + hash;
    const data = await (await fetch(url, { signal: AbortSignal.timeout(16000) })).json();
    assert.ok(data.successful && data.hash === hash);
    const fee = Number(data.fee_charged);
    assert.ok(Number.isSafeInteger(fee) && fee > 0);
    total += fee;
    rows.push([trial, names[i], data.ledger, fee, url].join(','));
    if (names[i].includes('claim')) {
      const credit =
        i === 4
          ? first.credit
          : i === 5
            ? second.credit
            : { account: g.result.recipient, amount: '0.0005501' };
      const effects = await (await fetch(url + '/effects')).json();
      assert.ok(
        effects._embedded.records.some(
          (e) =>
            e.type === 'account_credited' &&
            e.asset_type === 'native' &&
            e.account === credit.account &&
            e.amount === credit.amount,
        ),
      );
    }
  }
  console.log(trial, total, 'stroops', total / 1e7, 'test XLM');
}
await writeFile(new URL('../docs/receipt-costs.csv', import.meta.url), rows.join('\n') + '\n');
