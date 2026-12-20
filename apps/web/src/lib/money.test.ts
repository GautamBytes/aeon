import assert from 'node:assert/strict';
import test from 'node:test';
import { payable, preview } from './money.ts';

test('rejects tiny, invalid and over-limit deposits', () => {
  for (const amount of ['0.0000001', '0.0009999', '-1', '1e-2', 'NaN', '1.00000001', '100.0000001'])
    assert.equal(payable(amount), false);
  assert.ok(payable('0.001'));
  assert.ok(payable('100'));
});
test('uses the original balance and assigns remainder to the final claim', () => {
  const state = { balance: '10.0000001', snapshot: '0', claimedBps: 0 };
  assert.equal(preview(state, 6000), '6');
  assert.equal(
    preview({ ...state, balance: '4.0000001', claimedBps: 6000, snapshot: state.balance }, 4000),
    '4.0000001',
  );
  assert.equal(preview({ ...state, balance: '0.001' }, 1), '0.0000001');
  assert.equal(preview({ ...state, balance: '0.0000001' }, 6000), '0');
});

test('direct transfers after opening affect only the final share', () => {
  const state = { balance: '0.0014', snapshot: '0.001', claimedBps: 6000 };
  assert.equal(preview(state, 2500), '0.00025');
  assert.equal(preview({ ...state, balance: '0.00115', claimedBps: 8500 }, 1500), '0.00115');
});

test('snapshot reserve excludes late transfers and includes the rounding remainder', () => {
  const state = { balance: '0.0011501', snapshot: '0.0010001', claimedBps: 8500, remainingSnapshot: '0.0001501' };
  assert.equal(preview(state, 1500), '0.0001501');
  assert.equal(preview({ ...state, remainingSnapshot: null }, 1500), '0.00015');
  assert.equal(preview({ ...state, claimedBps: 0 }, 10000), '0.0011501');
});
