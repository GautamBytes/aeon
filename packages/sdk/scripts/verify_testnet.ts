import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rpc as SorobanRpc } from '@stellar/stellar-sdk';
import { TESTNET_RPC_URL, bytesScVal, simulateRead } from '../src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEPLOY_FILE = path.resolve(__dirname, '../../../deployments/testnet-latest.json');

async function main() {
  const data = JSON.parse(readFileSync(DEPLOY_FILE, 'utf8'));
  const server = new SorobanRpc.Server(TESTNET_RPC_URL);

  console.log('=== Verifying Live AEON Deployment on Stellar Protocol 30 Testnet ===');
  const { aeonRegistry, aeonVault } = data.contracts;
  const source = data.accounts.owner;

  const version = await simulateRead<number>(server, source, aeonVault, 'version');
  const cfg = await simulateRead<Record<string, unknown>>(server, source, aeonVault, 'get_config');
  const vaultCount = await simulateRead<bigint>(server, source, aeonRegistry, 'vault_count');
  const aliceNullifierSpent = await simulateRead<boolean>(
    server,
    source,
    aeonVault,
    'is_nullifier_spent',
    [bytesScVal(data.demoSeals[0].nullifierHex)],
  );

  console.log(`  AeonRegistry:       ${aeonRegistry} (vault_count=${vaultCount})`);
  console.log(`  AeonVault:          ${aeonVault} (version=v${version})`);
  console.log(`  Root sealed:        ${cfg.root_sealed}`);
  console.log(`  Estate unlocked:    ${cfg.estate_unlocked}`);
  console.log(`  Claimed bps:        ${cfg.claimed_bps} / 10000`);
  console.log(`  V2 Guardian delay:  ${cfg.guardian_delay_secs}s (CAP-86 sparse field)`);
  console.log(`  Alice nullifier:    spent=${aliceNullifierSpent}`);
  console.log(`  Claim tx hash:      ${data.transactions.claimEstateAlice}`);

  if (
    version !== 2 ||
    !cfg.estate_unlocked ||
    Number(cfg.claimed_bps) !== 6000 ||
    !aliceNullifierSpent
  ) {
    throw new Error('On-chain state verification mismatch!');
  }
  console.log('\n✅ All live Stellar Protocol 30 Testnet assertions PASSED!');
}

main().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
