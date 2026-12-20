import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { Keypair, Networks, Transaction } from '@stellar/stellar-sdk';
import { POST } from './route.ts';
import { fundFriendbot } from '@aeon/sdk';

test(
  'an external Testnet signer can deploy, reconnect, and sign owner actions',
  { skip: process.env.AEON_LIVE !== '1' },
  async () => {
    const keys = Keypair.random();
    const external = keys.publicKey();
    await fundFriendbot(external);
    async function call(
      action: string,
      fields: Record<string, unknown> = {},
    ): Promise<{
      unsigned?: string;
      hash?: string;
      vault?: string;
      seconds?: number;
      guardianDelay?: number;
      owner?: string;
    }> {
      const res = await POST(
        new NextRequest('http://localhost:34999/api/estate', {
          method: 'POST',
          headers: {
            host: 'localhost:34999',
            origin: 'http://localhost:34999',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ external, action, ...fields }),
        }),
      );
      const data = await res.json();
      assert.equal(res.status, 200, data.error);
      if (!data.unsigned) return data;
      const tx = new Transaction(data.unsigned, Networks.TESTNET);
      assert.equal(tx.source, external);
      assert.equal(tx.operations.length, 1);
      tx.sign(keys);
      return await call('submit', { signed: tx.toXDR() });
    }
    const { vault, hash } = await call('create', { seconds: 60 });
    console.log('External account deployment', vault, hash);
    assert.equal((await call('status', { vault })).owner, external);
    const update = await call('interval', { vault, seconds: 300 });
    assert.equal((await call('status', { vault })).seconds, 300);
    console.log('Interval', update.hash);
    const grace = await call('delay', { vault, seconds: 60 });
    assert.equal((await call('status', { vault })).guardianDelay, 60);
    console.log('Grace', grace.hash);
    const bump = await call('extendRegistry', { vault });
    console.log('Renew', bump.hash);
  },
);
