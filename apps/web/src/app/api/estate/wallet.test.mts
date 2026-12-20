import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { Transaction, Networks } from '@stellar/stellar-sdk';
import { POST } from './route.ts';
const origin = 'http://localhost:35291';
const call = (body: Record<string, unknown>) =>
  POST(
    new NextRequest(origin + '/api/estate', {
      method: 'POST',
      headers: { host: 'localhost:35291', origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
test('resume never funds a new wallet', async () => {
  const r = await call({ action: 'resume' });
  assert.deepEqual(await r.json(), { address: '', vaults: [] });
  assert.equal(r.headers.get('Set-Cookie'), null);
});
test('read-only V2 status and an unsigned Varial deployment from a public address', async () => {
  const dep = JSON.parse(readFileSync('../../deployments/testnet-latest.json', 'utf8'));
  const external = dep.accounts.owner;
  const r = await call({ action: 'status', vault: dep.contracts.aeonVault });
  const state = await r.json();
  assert.equal(r.status, 200, JSON.stringify(state));
  assert.equal(r.headers.get('Set-Cookie'), null);
  assert.ok(state.ttlLedgers > 0);
  console.log('Testnet storage', state.storage);
  assert.ok(state.storage.secondsPerLedger > 0);
  for (const until of Object.values(state.storage.until) as number[])
    assert.ok(until > state.storage.ledger);
  assert.equal(state.owner, external);
  assert.equal(state.remainingSnapshot, state.balance);
  const res = await call({ action: 'create', seconds: 60, external });
  const proposal = await res.json();
  assert.equal(res.status, 200, JSON.stringify(proposal));
  const tx = new Transaction(proposal.unsigned, Networks.TESTNET);
  assert.equal(tx.source, external);
  assert.equal(tx.signatures.length, 0);
  assert.equal(tx.operations.length, 1);
  assert.equal((await call({ action: 'submit', external, signed: proposal.unsigned })).status, 400);
});

test('the original registry remains readable and uses its own payout rule', async () => {
  const response = await call({
    action: 'status',
    vault: 'CCHSWFAMDAV4DEBYGLFMMJXLTEGOUHXM4LJFGUC53L6ANO5FNJ7LHUNI',
  });
  assert.equal(response.status, 200);
  const old = await response.json();
  console.log('Original submission storage', old.storage);
  assert.equal(old.remainingSnapshot, undefined);
  assert.equal(old.legacy, false);
});
