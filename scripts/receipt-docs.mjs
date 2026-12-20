import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
const record = JSON.parse(readFileSync('deployments/testnet-latest.json', 'utf8'));
const old = readFileSync('README.md', 'utf8');
const start = old.indexOf('### Key Verified Testnet Transactions');
const end = old.indexOf('Live Testnet negative simulations', start);
assert.ok(start > 0 && end > start);
const m = record.metrics;
const rows = [
  ['Deploy verifier', 'deployGroth16Verifier', 'Standalone proof checks'],
  ['Deploy vault', 'deployVault', 'V1 external reference'],
  ['Supply 5 XLM', 'supplyToYield', 'Test yield adapter'],
  [
    'Seal beneficiary plan',
    'sealBeneficiaries',
    'Commitment `' + record.beneficiaryRootHex.slice(0, 12) + '…`',
  ],
  ['P-256 heartbeat', 'passkeyHeartbeat', 'CLI software key'],
  ['Governed upgrade', 'executeUpgradeV2', 'V1 to V2'],
  [
    'First claim',
    'claimEstateAlice',
    Number(m.alicePayoutStroops).toLocaleString('en-US') +
      ' stroops paid, fee ' +
      (Number(m.claimFeeStroops) / 1e7).toFixed(7) +
      ' test XLM, ledger ' +
      m.claimLedger,
  ],
];
const table = rows
  .map(([label, key, result]) => {
    const hash = record.transactions[key];
    assert.match(hash, /^[0-9a-f]{64}$/);
    return (
      '| ' +
      label +
      ' | [' +
      hash.slice(0, 8) +
      '…' +
      hash.slice(-8) +
      '](https://horizon-testnet.stellar.org/transactions/' +
      hash +
      ') | ' +
      result +
      ' |'
    );
  })
  .join('\n');
const updated =
  old.slice(0, start) +
  '### Key Verified Testnet Transactions\n\n| Milestone | Transaction | Result |\n|---|---|---|\n' +
  table +
  '\n\n' +
  old.slice(end);
if (process.argv.includes('--write')) writeFileSync('README.md', updated);
else
  assert.ok(
    updated === old,
    'README receipt mismatch. Reconcile deployment details and run node scripts/receipt-docs.mjs --write',
  );
for (const address of Object.values(record.contracts))
  assert.ok(updated.includes(address), 'Update README contract ' + address);
console.log('Verified seven linked transaction labels, claim metrics and deployed addresses.');
