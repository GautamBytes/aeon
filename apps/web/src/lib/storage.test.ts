import test from 'node:test';
import assert from 'node:assert/strict';
import { storageHealth, type StorageSnapshot } from './storage.ts';

const snapshot: StorageSnapshot = {
  ledger: 100,
  secondsPerLedger: 5,
  until: { vault: 80000, registry: 90000, reference: 90000, vaultCode: 40000, registryCode: 60000 },
};

test('shortest dependency compared with the ledger unlock window', () => {
  assert.equal(storageHealth(snapshot, 10).warning, 'current');
  assert.equal(storageHealth(snapshot, 199500).warning, 'early');
  assert.equal(storageHealth(snapshot, 199500).first, 'vaultCode');
  assert.equal(storageHealth({ ...snapshot, ledger: 39999 }, 0).warning, 'soon');
  assert.equal(storageHealth({ ...snapshot, ledger: 40000 }, 0).warning, 'boundary');
});
test('partial reads and missing timings are never shown as all clear', () => {
  assert.equal(storageHealth(null, 5).warning, 'unknown');
  assert.equal(storageHealth({ ...snapshot, secondsPerLedger: null }, 0).warning, 'unknown');
  const missing = { ...snapshot, until: { ...snapshot.until, registry: null } };
  assert.equal(storageHealth(missing, 0).warning, 'unknown');
  assert.equal(storageHealth(missing, 200000).warning, 'early');
  assert.equal(storageHealth(missing, 200000).incomplete, true);
});
