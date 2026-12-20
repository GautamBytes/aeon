import test from 'node:test';
import assert from 'node:assert/strict';
import { formatXlm, distributable } from './amounts.ts';
test('a plan cannot allocate a fraction below a stroop', () => {
  assert.equal(distributable([6000, 4000], 1n), false);
  assert.equal(distributable([1, 9999], 9999n), false);
  assert.equal(distributable([1, 9999], 10000n), true);
  assert.equal(distributable([10000], 0n), false);
  assert.equal(distributable([10000], 1n), false);
  assert.equal(distributable([10001, -1], 50000n), false);
  assert.equal(distributable([9999], 10000n), false);
  assert.equal(formatXlm(1n), '0.0000001');
  assert.equal(formatXlm(100000000n), '10');
  assert.equal(formatXlm(0n), '0');
});
