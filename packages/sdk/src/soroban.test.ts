import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Account, Keypair, type Transaction, StrKey, rpc, xdr } from '@stellar/stellar-sdk';
import { PendingTransactionError, simulateRead, uploadWasm } from './soroban.ts';

const signer = Keypair.random();
const vault = StrKey.encodeContract(Buffer.alloc(32));
const account = () => new Account(signer.publicKey(), '1');
const queueFull = { code: -32004, message: 'preflight queue full; retry later' };

test('a saturated preflight queue recovers without retrying a contract error', async (t) => {
  const server = new rpc.Server('https://example.invalid');
  t.mock.method(server, 'getAccount', account);
  let calls = 0;
  t.mock.method(server, 'simulateTransaction', async () => {
    if (++calls === 1) throw queueFull;
    if (calls === 2) return { result: { retval: xdr.ScVal.scvU32(12) } };
    return { error: 'Error(Contract, #7)' };
  });
  const read = () => simulateRead(server, signer.publicKey(), vault, 'seconds_until_unlock');
  assert.equal(await read(), 12);
  await assert.rejects(read(), /Error\(Contract, #7\)/);
  assert.equal(calls, 3);
});

test('concurrent identical uploads recover a lost acknowledgement by signed hash', async (t) => {
  const server = new rpc.Server('https://example.invalid');
  t.mock.method(server, 'getAccount', account);
  t.mock.method(server, 'prepareTransaction', (tx: Transaction) => tx);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const submitted: string[] = [];
  t.mock.method(server, 'sendTransaction', async (tx: Transaction) => {
    submitted.push(Buffer.from(tx.hash()).toString('hex'));
    throw new Error('socket hang up');
  });
  const queried: string[] = [];
  t.mock.method(server, 'getTransaction', async (hash: string) => {
    queried.push(hash);
    if (queried.length === 1) throw queueFull;
    if (queried.length === 2) return { status: 'NOT_FOUND' };
    return {
      status: 'SUCCESS', txHash: hash, ledger: 9,
      returnValue: xdr.ScVal.scvBytes(Buffer.alloc(32)),
    };
  });
  const run = () => uploadWasm(server, signer, Buffer.from('test'));
  const [a, b] = await Promise.all([run(), run()]);
  assert.deepEqual(a, b);
  assert.equal(a.ledger, 9);
  assert.deepEqual(submitted, [a.hash]);
  assert.deepEqual(queried, Array(3).fill(a.hash));
});

test('an unanswered submission exposes its hash after the deadline and never resends', async (t) => {
  const server = new rpc.Server('https://example.invalid');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  t.mock.method(server, 'getAccount', account);
  t.mock.method(server, 'prepareTransaction', (tx: Transaction) => tx);
  const submitted: string[] = [];
  t.mock.method(server, 'sendTransaction', async (tx: Transaction) => {
    submitted.push(Buffer.from(tx.hash()).toString('hex'));
    return new Promise(() => {});
  });
  const polls = t.mock.method(server, 'getTransaction', async () => ({ status: 'NOT_FOUND' }));
  const result = assert.rejects(uploadWasm(server, signer, Buffer.from('test')), (e) => {
    assert.ok(e instanceof PendingTransactionError);
    assert.equal(e.hash, submitted[0]);
    return true;
  });
  for (let i = 0; i < 45; i++) {
    await new Promise<void>((done) => setImmediate(done));
    t.mock.timers.tick(1500);
  }
  await result;
  assert.equal(submitted.length, 1);
  assert.ok(polls.mock.callCount() > 0);
});

test('preflight congestion has a finite retry budget', async (t) => {
  const server = new rpc.Server('https://example.invalid');
  t.mock.method(server, 'getAccount', account);
  const reads = t.mock.method(server, 'simulateTransaction', async () => { throw queueFull; });
  await assert.rejects(simulateRead(server, signer.publicKey(), vault, 'get_config'), queueFull);
  assert.equal(reads.mock.callCount(), 4);
});
