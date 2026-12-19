import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rpc as SorobanRpc } from '@stellar/stellar-sdk';
import {
  TESTNET_RPC_URL,
  addressScVal,
  bytesScVal,
  simulateGroth16VerifyOnChain,
  simulateRead,
  stringScVal,
} from '../src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEPLOY_FILE = path.resolve(__dirname, '../../../deployments/testnet-latest.json');
const VECTOR_FILE = path.resolve(__dirname, '../../../circuits/artifacts/soroban_test_vector.json');

async function main() {
  const data = JSON.parse(readFileSync(DEPLOY_FILE, 'utf8'));
  const vector = JSON.parse(readFileSync(VECTOR_FILE, 'utf8'));
  const server = new SorobanRpc.Server(TESTNET_RPC_URL);

  console.log('=== Verifying Live AEON Deployment on Stellar Protocol 30 Testnet ===');
  const { aeonRegistry, aeonVault, aeonYieldPool, groth16Verifier } = data.contracts;
  const source = data.accounts.owner;

  const [version, cfg, vaultCount, aliceNullifierSpent, yieldPos, activeTrackWasm] =
    await Promise.all([
      simulateRead<number>(server, source, aeonVault, 'version'),
      simulateRead<Record<string, unknown>>(server, source, aeonVault, 'get_config'),
      simulateRead<bigint>(server, source, aeonRegistry, 'vault_count'),
      simulateRead<boolean>(server, source, aeonVault, 'is_nullifier_spent', [
        bytesScVal(data.demoSeals[0].nullifierHex),
      ]),
      simulateRead<bigint>(server, source, aeonYieldPool, 'position_balance', [
        addressScVal(aeonVault),
      ]),
      simulateRead<Buffer | null>(server, source, aeonRegistry, 'current_wasm', [
        stringScVal('aeon-vault-stable'),
      ]),
    ]);

  const activeTrackHex = activeTrackWasm ? Buffer.from(activeTrackWasm).toString('hex') : '';
  const verifierOk = groth16Verifier
    ? await simulateGroth16VerifyOnChain(
        server,
        source,
        groth16Verifier,
        vector.vk,
        vector.proof,
        vector.public_inputs,
      )
    : false;

  console.log(`  AeonRegistry:       ${aeonRegistry} (vault_count=${vaultCount})`);
  console.log(`  Track V2 WASM:      ${activeTrackHex === data.wasmHashes.aeonVaultV2 ? 'MATCH' : 'MISMATCH'} (${activeTrackHex.slice(0, 16)}...)`);
  console.log(`  AeonVault:          ${aeonVault} (version=v${version})`);
  console.log(`  AeonYieldPool:      ${aeonYieldPool} (vault position=${yieldPos} stroops — unwound)`);
  console.log(`  Groth16Verifier:    ${groth16Verifier} (live BN254 pairing=${verifierOk})`);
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
    !aliceNullifierSpent ||
    BigInt(yieldPos) !== 0n ||
    activeTrackHex !== data.wasmHashes.aeonVaultV2 ||
    !verifierOk
  ) {
    throw new Error('On-chain state verification mismatch!');
  }
  console.log('\n✅ All live Stellar Protocol 30 Testnet assertions PASSED!');
}

main().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
