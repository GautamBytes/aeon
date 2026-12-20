import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Keypair, rpc, type xdr } from '@stellar/stellar-sdk';
import {
  TESTNET_RPC_URL,
  fundFriendbot,
  addressScVal as addr,
  bytesScVal as bytes,
  stringScVal,
  u32ScVal,
  u64ScVal,
  i128ScVal,
  vkToScVal,
  optionBytesScVal,
  loadEncodedVk,
  generateBeneficiaryPlan,
  proveHeirClaim,
  proofToScVal,
  signClaimWithSeal,
  buildCanonicalClaimMessage,
  simulateRead,
  invokeContract,
  terminateProver,
} from '../src/index.ts';

if (!process.argv.includes('--live')) {
  console.log('Pass --live for an isolated two-heir settlement with free Testnet XLM.');
  process.exit(0);
}
const server = new rpc.Server(TESTNET_RPC_URL);
const { contracts } = JSON.parse(
  readFileSync(new URL('../../../deployments/testnet-latest.json', import.meta.url), 'utf8'),
);
const artifacts = fileURLToPath(new URL('../../../circuits/artifacts/', import.meta.url));
const [owner, first, last] = [Keypair.random(), Keypair.random(), Keypair.random()];
const ownerAddr = addr(owner.publicKey());
const send = async (key: Keypair, to: string, op: string, args: xdr.ScVal[] = []) => {
  const tx = await invokeContract(server, key, to, op, args);
  console.log(op, tx.hash, String(tx.returnValue));
  return tx.returnValue;
};
try {
  await Promise.all([owner, first, last].map((k) => fundFriendbot(k.publicKey())));
  const vault = String(
    await send(owner, contracts.aeonRegistry, 'deploy_vault', [
      bytes(randomBytes(32)),
      stringScVal('aeon-vault-stable'),
      ownerAddr,
      addr(contracts.nativeXlmSac),
      u64ScVal(1),
      vkToScVal(loadEncodedVk(artifacts)),
      optionBytesScVal(null),
    ]),
  );
  const read = (op: string) => simulateRead(server, owner.publicKey(), vault, op);
  assert.equal(
    ((await read('get_config')) as { remaining_snapshot?: bigint }).remaining_snapshot,
    0n,
  );
  await send(owner, vault, 'deposit', [ownerAddr, i128ScVal(10001)]);
  const plan = await generateBeneficiaryPlan([
    { label: 'One', shareBps: 6000 },
    { label: 'Two', shareBps: 4000 },
  ]);
  await send(owner, vault, 'seal_beneficiaries', [bytes(plan.merkleRootHex)]);
  const claimArgs = async (k: Keypair, index: number) => {
    const s = plan.seals[index];
    const { proof } = await proveHeirClaim(s, artifacts);
    const message = buildCanonicalClaimMessage(vault, k.publicKey(), s.nullifierHex, s.shareBps);
    return [
      addr(k.publicKey()),
      u32ScVal(s.shareBps),
      bytes(s.nullifierHex),
      bytes(s.pkHex),
      bytes(signClaimWithSeal(s, message)),
      proofToScVal(proof),
    ];
  };
  const args = await claimArgs(first, 0);
  for (let check = 0; check < 15; check++) {
    if ((await read('seconds_until_unlock')) === 0n) break;
    await new Promise((r) => setTimeout(r, 2000));
  }
  assert.equal(await simulateRead(server, first.publicKey(), vault, 'claim_estate', args), 6000n);
  const attempts = await Promise.allSettled(
    [first, owner].map((k) => send(k, vault, 'claim_estate', args)),
  );
  for (const result of attempts)
    if (result.status === 'rejected')
      console.log('Race result', String(result.reason).split('\n')[0].slice(0, 130));
  assert.equal(attempts.filter((x) => x.status === 'fulfilled' && x.value === 6000n).length, 1);
  assert.equal(attempts.filter((x) => x.status === 'rejected').length, 1);
  assert.equal(await read('total_estate_value'), 4001n);
  await send(owner, contracts.nativeXlmSac, 'transfer', [ownerAddr, addr(vault), i128ScVal(10000)]);
  assert.equal(await read('total_estate_value'), 14001n);
  await assert.rejects(() => read('recover_surplus'), /Error\(Contract/);
  assert.equal(await send(last, vault, 'claim_estate', await claimArgs(last, 1)), 4001n);
  assert.equal(await read('total_estate_value'), 10000n);
  assert.equal(await send(owner, vault, 'recover_surplus'), 10000n);
  assert.equal(await read('total_estate_value'), 0n);
  console.log(
    'PASS: one claim paid once, late transfer separated, snapshot and owner recovery settled.',
  );
} finally {
  await terminateProver();
}
