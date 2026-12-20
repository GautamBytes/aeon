import { rpc } from '@stellar/stellar-sdk';
import { TESTNET_RPC_URL } from '@aeon/sdk';
import { readFileSync } from 'node:fs';
import { inspectStorage } from './src/app/api/estate/storage.ts';
import { storageHealth, storageLabels, type StorageKey } from './src/lib/storage.ts';
const server = new rpc.Server(TESTNET_RPC_URL);
const { contracts } = JSON.parse(readFileSync('../../deployments/testnet-latest.json', 'utf8'));
const original = {
  aeonVault: 'CCHSWFAMDAV4DEBYGLFMMJXLTEGOUHXM4LJFGUC53L6ANO5FNJ7LHUNI',
  aeonRegistry: 'CBE2HU3NRR2VDDB64OUTE7TFSF3TZYX4KDNSLNV3D7Y7F3F377CVCVUP',
};
for (const [name, deployment] of [
  ['Local verification', contracts],
  ['Submitted demonstration', original],
] as const) {
  console.log(name, deployment.aeonVault);
  try {
    const state = await inspectStorage(
      server,
      deployment.aeonVault,
      deployment.aeonRegistry,
      'aeon-vault-stable',
    );
    const { secondsPerLedger: rate, ledger } = state;
    const health = storageHealth(state, 0);
    const checked = Date.now();
    console.log('At ledger', ledger, 'estimated seconds per ledger', rate ?? 'unknown');
    for (const k of Object.keys(state.until) as StorageKey[]) {
      const end = state.until[k];
      const projected =
        rate && end
          ? new Date(checked + Math.max(0, end - ledger) * rate * 1000).toISOString()
          : 'unknown';
      console.log(storageLabels[k], end ?? 'unknown', projected);
    }
    console.log(
      'Earliest known limit',
      health.first ? storageLabels[health.first] : 'unknown',
      health.warning,
    );
    if (health.incomplete) process.exitCode = 1;
  } catch {
    console.log('Could not inspect this Testnet deployment.');
    process.exitCode = 1;
  }
}
console.log('Read only. Estimates vary by ledger speed. No renewal has been requested.');
