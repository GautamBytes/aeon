import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { strict as assert } from 'node:assert';
import { setTimeout as wait } from 'node:timers/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

if (!process.argv.includes('--live')) {
  console.log(
    'With --live: use a disposable SDK signer across two separate localhost processes. Broadcasts only to Stellar Testnet. No extension or personal wallet is used.',
  );
  process.exit(0);
}
const { Keypair, Networks, Transaction, Address } = createRequire(
  new URL('../apps/web/package.json', import.meta.url),
)('@stellar/stellar-sdk');
const { fundFriendbot } = await import('../packages/sdk/src/soroban.ts');
const key = Keypair.random(),
  external = key.publicKey();
const evidence = { network: 'testnet', signer: 'disposable SDK', receipts: [] };
const out = path.resolve(process.env.AEON_EVIDENCE || 'output/verification');
await mkdir(out, { recursive: true });
async function session(port, fn) {
  const url = 'http://localhost:' + port;
  assert.equal(
    await fetch(url).then(
      () => true,
      () => false,
    ),
    false,
    'port in use',
  );
  const child = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', String(port)],
    { cwd: 'apps/web', stdio: 'ignore' },
  );
  try {
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw Error('Server exited');
      if (
        await fetch(url).then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
      await wait(250);
    }
    async function call(action, fields = {}, sign = true) {
      const res = await fetch(url + '/api/estate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: url },
        body: JSON.stringify({ external, action, ...fields }),
        signal: AbortSignal.timeout(105000),
      });
      assert.ok(!res.headers.has('set-cookie'));
      const data = await res.json();
      assert.ok(res.ok, data.error);
      if (!data.unsigned || !sign) return data;
      const tx = new Transaction(data.unsigned, Networks.TESTNET);
      assert.equal(tx.source, external);
      assert.equal(tx.operations.length, 1);
      assert.equal(tx.operations[0].type, 'invokeHostFunction');
      const expected = { create: 'deploy_vault', deposit: 'deposit', heartbeat: 'heartbeat' }[
        action
      ];
      const op = tx.operations[0].func.invokeContract;
      assert.equal(op.functionName.toString(), expected);
      const expectedId = fields.vault || registry;
      assert.equal(Address.fromScAddress(op.contractAddress).toString(), expectedId);
      tx.sign(key);
      const paid = await call('submit', { signed: tx.toXDR() });
      assert.equal(paid.hash, Buffer.from(tx.hash()).toString('hex'));
      evidence.receipts.push({ action, hash: paid.hash });
      return paid;
    }
    await fn(call);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
}
const registry = createRequire(import.meta.url)('../deployments/testnet-latest.json').contracts
  .aeonRegistry;
await fundFriendbot(external);
const port = Number(process.env.AEON_PORT || 36231);
let vault;
await session(port, async (call) => {
  const a = await call('account');
  assert.equal(a.address, external);
  const unsigned = await call('create', { seconds: 60 }, false);
  assert.ok(unsigned.unsigned);
  assert.equal(evidence.receipts.length, 0);
  console.log('Prepared and discarded unsigned request. No signature granted.');
  ({ vault } = await call('create', { seconds: 60 }));
  assert.equal((await call('status', { vault })).owner, external);
  console.log('Created Testnet owner vault', vault);
});
await session(port + 1, async (call) => {
  const state = await call('status', { vault });
  assert.equal(state.owner, external);
  assert.equal(state.heartbeatNonce, 0);
  await call('heartbeat', { vault });
  const fresh = await call('status', { vault });
  assert.equal(fresh.heartbeatNonce, 1);
  assert.equal(fresh.owner, external);
  evidence.vault = vault;
  evidence.heartbeatNonce = fresh.heartbeatNonce;
  console.log(
    'Fresh local process and origin: original owner matched and signed check-in verified',
  );
});
await writeFile(path.join(out, 'reconnect.json'), JSON.stringify(evidence, null, 2));
