import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Address,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc as SorobanRpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import {
  TESTNET_PASSPHRASE,
  TESTNET_RPC_URL,
  addressScVal,
  buildCanonicalClaimMessage,
  buildCanonicalHeartbeatDigest,
  bytesScVal,
  createPasskeyKeypair,
  fundFriendbot,
  generateBeneficiaryPlan,
  i128ScVal,
  invokeContract,
  loadEncodedVk,
  optionAddressScVal,
  optionBytesScVal,
  proofToScVal,
  proveHeirClaim,
  signClaimWithSeal,
  signPasskeyDigest,
  simulateRead,
  stringScVal,
  terminateProver,
  u32ScVal,
  u64ScVal,
  uploadWasm,
  vkToScVal,
} from '../src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const WASM_DIR = path.join(ROOT, 'target/wasm32v1-none/release');
const ARTIFACTS_DIR = path.join(ROOT, 'circuits/artifacts');
const DEPLOY_DIR = path.join(ROOT, 'deployments');

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function deployContractFromWasmHash(
  server: SorobanRpc.Server,
  signer: Keypair,
  wasmHashHex: string,
  ctorArgs: xdr.ScVal[],
): Promise<{ contractId: string; hash: string; ledger: number }> {
  const account = await server.getAccount(signer.publicKey());
  const salt = randomBytes(32);
  const tx = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase: TESTNET_PASSPHRASE,
  })
    .addOperation(
      Operation.createCustomContract({
        address: new Address(signer.publicKey()),
        wasmHash: Buffer.from(wasmHashHex, 'hex'),
        salt,
        constructorArgs: ctorArgs,
      }),
    )
    .setTimeout(120)
    .build();

  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === 'ERROR') {
    throw new Error(`deployContract ERROR: ${JSON.stringify(sent.errorResult)}`);
  }

  for (let i = 0; i < 40; i++) {
    await sleep(1500);
    const st = await server.getTransaction(sent.hash);
    if (st.status === SorobanRpc.Api.GetTransactionStatus.SUCCESS) {
      const contractId = String(scValToNative(st.returnValue!));
      return { contractId, hash: sent.hash, ledger: st.ledger };
    }
    if (st.status === SorobanRpc.Api.GetTransactionStatus.FAILED) {
      throw new Error(`deployContract FAILED: ${sent.hash}`);
    }
  }
  throw new Error(`Timed out waiting for contract deploy ${sent.hash}`);
}

async function main() {
  const server = new SorobanRpc.Server(TESTNET_RPC_URL);
  const nativeXlmSac = Asset.native().contractId(Networks.TESTNET);

  console.log('==================================================================');
  console.log('  AEON — Live Stellar Protocol 30 ("Bell") Testnet Deployment & E2E');
  console.log('==================================================================');
  console.log(`RPC:            ${TESTNET_RPC_URL}`);
  console.log(`Native XLM SAC: ${nativeXlmSac}\n`);

  const owner = Keypair.random();
  const guardian = Keypair.random();
  const alice = Keypair.random();
  const bob = Keypair.random();

  console.log('1) Funding fresh Testnet accounts via Friendbot...');
  await Promise.all([
    fundFriendbot(owner.publicKey()),
    fundFriendbot(guardian.publicKey()),
    fundFriendbot(alice.publicKey()),
    fundFriendbot(bob.publicKey()),
  ]);
  console.log(`   Owner/Admin: ${owner.publicKey()}`);
  console.log(`   Guardian:    ${guardian.publicKey()}`);
  console.log(`   Alice Heir:  ${alice.publicKey()}`);
  console.log(`   Bob Heir:    ${bob.publicKey()}\n`);

  console.log('2) Uploading Protocol 30 compiled WASMs to Testnet...');
  const v1Wasm = readFileSync(path.join(WASM_DIR, 'aeon_vault.wasm'));
  const v2Wasm = readFileSync(path.join(WASM_DIR, 'aeon_vault_v2.wasm'));
  const regWasm = readFileSync(path.join(WASM_DIR, 'aeon_registry.wasm'));
  const yieldWasm = readFileSync(path.join(WASM_DIR, 'aeon_yield_adapter.wasm'));
  const verifierWasm = readFileSync(path.join(WASM_DIR, 'aeon_groth16_verifier.wasm'));

  const upV1 = await uploadWasm(server, owner, v1Wasm);
  const upV2 = await uploadWasm(server, owner, v2Wasm);
  const upReg = await uploadWasm(server, owner, regWasm);
  const upYield = await uploadWasm(server, owner, yieldWasm);
  const upVerifier = await uploadWasm(server, owner, verifierWasm);

  console.log(`   AeonVault V1 WASM:      ${upV1.wasmHashHex}`);
  console.log(`   AeonVault V2 WASM:      ${upV2.wasmHashHex}`);
  console.log(`   AeonRegistry WASM:      ${upReg.wasmHashHex}`);
  console.log(`   AeonYieldPool WASM:     ${upYield.wasmHashHex}`);
  console.log(`   Groth16Verifier WASM:   ${upVerifier.wasmHashHex}\n`);

  console.log('3) Deploying AeonRegistry (CAP-85), AeonYieldPool & standalone Groth16Verifier...');
  const regDeploy = await deployContractFromWasmHash(server, owner, upReg.wasmHashHex, [
    addressScVal(owner.publicKey()),
    addressScVal(guardian.publicKey()),
    u64ScVal(5),
  ]);
  const yieldDeploy = await deployContractFromWasmHash(server, owner, upYield.wasmHashHex, [
    addressScVal(owner.publicKey()),
    addressScVal(nativeXlmSac),
    u32ScVal(500),
  ]);
  const verifierDeploy = await deployContractFromWasmHash(
    server,
    owner,
    upVerifier.wasmHashHex,
    [],
  );
  console.log(`   AeonRegistry:    ${regDeploy.contractId} (tx: ${regDeploy.hash})`);
  console.log(`   AeonYieldPool:   ${yieldDeploy.contractId} (tx: ${yieldDeploy.hash})`);
  console.log(`   Groth16Verifier: ${verifierDeploy.contractId} (tx: ${verifierDeploy.hash})`);

  const trackTag = 'aeon-vault-stable';
  const txRegTrack = await invokeContract(server, owner, regDeploy.contractId, 'register_track', [
    stringScVal(trackTag),
    bytesScVal(upV1.wasmHashHex),
  ]);
  const txFundReserve = await invokeContract(
    server,
    owner,
    yieldDeploy.contractId,
    'fund_yield_reserve',
    [addressScVal(owner.publicKey()), i128ScVal(20_000_000)],
  );
  console.log(`   Track registered:     ${txRegTrack.hash}`);
  console.log(`   Yield reserve funded: ${txFundReserve.hash}\n`);

  console.log('4) Deploying CAP-85 ExternalRef AeonVault with real secp256r1 passkey + BN254 VK...');
  const vk = loadEncodedVk(ARTIFACTS_DIR);
  const passkey = createPasskeyKeypair();
  const inactivitySecs = 15;
  const vaultSalt = randomBytes(32);

  const txDeployVault = await invokeContract<string>(
    server,
    owner,
    regDeploy.contractId,
    'deploy_vault',
    [
      bytesScVal(vaultSalt),
      stringScVal(trackTag),
      addressScVal(owner.publicKey()),
      addressScVal(nativeXlmSac),
      u64ScVal(inactivitySecs),
      vkToScVal(vk),
      optionBytesScVal(passkey.publicKeyHex),
    ],
  );
  const vaultId = txDeployVault.returnValue;
  const vBefore = await simulateRead<number>(server, owner.publicKey(), vaultId, 'version');
  console.log(`   AeonVault (ExternalRef): ${vaultId} (version=${vBefore}, tx=${txDeployVault.hash})\n`);

  console.log('5) Funding vault (10 XLM), supplying 5 XLM to Blend-compatible yield & sealing 3 hidden heirs...');
  const txDeposit = await invokeContract(server, owner, vaultId, 'deposit', [
    addressScVal(owner.publicKey()),
    i128ScVal(100_000_000),
  ]);
  const txSetYield = await invokeContract(server, owner, vaultId, 'set_yield_adapter', [
    optionAddressScVal(yieldDeploy.contractId),
  ]);
  const txSupply = await invokeContract(server, owner, vaultId, 'supply_to_yield', [
    i128ScVal(50_000_000),
  ]);

  const plan = await generateBeneficiaryPlan([
    { label: 'Alice (Primary Heir — 60%)', shareBps: 6000 },
    { label: 'Bob (Secondary Heir — 25%)', shareBps: 2500 },
    { label: 'Carol (Trust Reserve — 15%)', shareBps: 1500 },
  ]);
  const txSeal = await invokeContract(server, owner, vaultId, 'seal_beneficiaries', [
    bytesScVal(plan.merkleRootHex),
  ]);
  console.log(`   Deposit 10 XLM:      ${txDeposit.hash}`);
  console.log(`   Link Yield Adapter:  ${txSetYield.hash}`);
  console.log(`   Supply 5 XLM Yield:  ${txSupply.hash}`);
  console.log(`   Seal Merkle Root:    ${txSeal.hash} (root=0x${plan.merkleRootHex.slice(0, 16)}...)\n`);

  console.log('6) Executing real secp256r1 passkey liveness heartbeat on Testnet...');
  const digestBuf = await simulateRead<Buffer>(
    server,
    owner.publicKey(),
    vaultId,
    'heartbeat_digest',
  );
  const localHbDigest = buildCanonicalHeartbeatDigest(vaultId, 0);
  if (!Buffer.from(digestBuf).equals(Buffer.from(localHbDigest))) {
    throw new Error('SDK buildCanonicalHeartbeatDigest mismatch with on-chain heartbeat_digest!');
  }
  const p256Sig = signPasskeyDigest(passkey.secretHex, Uint8Array.from(digestBuf));
  const txPasskey = await invokeContract(server, owner, vaultId, 'heartbeat_passkey', [
    bytesScVal(p256Sig),
  ]);
  console.log(`   Passkey heartbeat OK: ${txPasskey.hash} (closeTimeMs=${txPasskey.closeTimeMs})\n`);

  console.log('7) Running governed CAP-85 V1 -> V2 fleet upgrade + CAP-86 zero-migration check...');
  const txPropose = await invokeContract(server, owner, regDeploy.contractId, 'propose_upgrade', [
    stringScVal(trackTag),
    bytesScVal(upV2.wasmHashHex),
  ]);
  console.log(`   Proposed V2 upgrade: ${txPropose.hash} (waiting 8s for timelock...)`);
  await sleep(8_000);

  const txExecUpgrade = await invokeContract(
    server,
    owner,
    regDeploy.contractId,
    'execute_upgrade',
    [stringScVal(trackTag)],
  );
  const vAfter = await simulateRead<number>(server, owner.publicKey(), vaultId, 'version');
  const cfgV2 = await simulateRead<Record<string, unknown>>(
    server,
    owner.publicKey(),
    vaultId,
    'get_config',
  );
  console.log(`   Atomic CAP-85 upgrade OK: ${txExecUpgrade.hash} (closeTimeMs=${txExecUpgrade.closeTimeMs})`);
  console.log(`   Vault version is now: v${vAfter}, CAP-86 guardian_delay_secs=${String(cfgV2.guardian_delay_secs)}`);

  const txGuardianDelay = await invokeContract(server, owner, vaultId, 'set_guardian_delay', [
    u64ScVal(5),
  ]);
  console.log(`   V2 set_guardian_delay(5): ${txGuardianDelay.hash}\n`);

  console.log('8) Waiting for inactivity + V2 guardian delay (~22s) so estate unlocks...');
  for (let attempt = 0; attempt < 20; attempt++) {
    const rem = await simulateRead<bigint>(
      server,
      alice.publicKey(),
      vaultId,
      'seconds_until_unlock',
    );
    if (Number(rem) === 0) break;
    console.log(`   Seconds until unlock: ${rem}s...`);
    await sleep(4_000);
  }

  console.log('\n9) Generating real BN254 Groth16 proof + FIPS-204 ML-DSA-65 signature for Alice (60%)...');
  const aliceSeal = plan.seals[0];
  const proofRes = await proveHeirClaim(aliceSeal, ARTIFACTS_DIR);
  console.log(`   Groth16 proof generated in ${proofRes.proveMs}ms!`);

  const claimMsgBuf = await simulateRead<Buffer>(
    server,
    alice.publicKey(),
    vaultId,
    'claim_message',
    [
      addressScVal(alice.publicKey()),
      bytesScVal(aliceSeal.nullifierHex),
      u32ScVal(aliceSeal.shareBps),
    ],
  );
  const localClaimMsg = buildCanonicalClaimMessage(
    vaultId,
    alice.publicKey(),
    aliceSeal.nullifierHex,
    aliceSeal.shareBps,
  );
  if (!Buffer.from(claimMsgBuf).equals(Buffer.from(localClaimMsg))) {
    throw new Error('SDK buildCanonicalClaimMessage mismatch with on-chain claim_message!');
  }
  const mldsaSig = signClaimWithSeal(aliceSeal, Uint8Array.from(claimMsgBuf));
  console.log(`   ML-DSA-65 signature generated (${mldsaSig.length} bytes)! Submitting live Testnet claim...`);

  const txClaim = await invokeContract<bigint>(server, alice, vaultId, 'claim_estate', [
    addressScVal(alice.publicKey()),
    u32ScVal(aliceSeal.shareBps),
    bytesScVal(aliceSeal.nullifierHex),
    bytesScVal(aliceSeal.pkHex),
    bytesScVal(mldsaSig),
    proofToScVal(proofRes.proof),
  ]);
  const nullifierSpent = await simulateRead<boolean>(
    server,
    alice.publicKey(),
    vaultId,
    'is_nullifier_spent',
    [bytesScVal(aliceSeal.nullifierHex)],
  );
  console.log(`   ✅ LIVE POST-QUANTUM + ZK CLAIM SUCCEEDED!`);
  console.log(`      Tx Hash:         ${txClaim.hash}`);
  console.log(`      Payout to Alice: ${txClaim.returnValue} stroops (60% of 10 XLM + auto-unwound yield)`);
  console.log(`      Nullifier spent: ${nullifierSpent}`);
  console.log(`      Fee charged:     ${txClaim.feeCharged} stroops`);
  console.log(`      Ledger:          ${txClaim.ledger} (closeTimeMs=${txClaim.closeTimeMs})\n`);

  console.log('10) Running live negative adversarial simulations on Testnet...');
  let replayRejected = false;
  try {
    await simulateRead(server, alice.publicKey(), vaultId, 'claim_estate', [
      addressScVal(alice.publicKey()),
      u32ScVal(aliceSeal.shareBps),
      bytesScVal(aliceSeal.nullifierHex),
      bytesScVal(aliceSeal.pkHex),
      bytesScVal(mldsaSig),
      proofToScVal(proofRes.proof),
    ]);
  } catch (err) {
    replayRejected = String(err).includes('Error(Contract, #9)');
    console.log(`   ✅ Replay attack rejected on Testnet: ${String(err).slice(0, 120)}`);
  }

  const bobSeal = plan.seals[1];
  const bobProof = await proveHeirClaim(bobSeal, ARTIFACTS_DIR);
  const bobClaimMsg = await simulateRead<Buffer>(
    server,
    bob.publicKey(),
    vaultId,
    'claim_message',
    [
      addressScVal(bob.publicKey()),
      bytesScVal(bobSeal.nullifierHex),
      u32ScVal(bobSeal.shareBps),
    ],
  );
  const bobSig = signClaimWithSeal(bobSeal, Uint8Array.from(bobClaimMsg));
  const bobBadSig = Uint8Array.from(bobSig);
  bobBadSig[42] ^= 0x01;
  let tamperedSigRejected = false;
  try {
    await simulateRead(server, bob.publicKey(), vaultId, 'claim_estate', [
      addressScVal(bob.publicKey()),
      u32ScVal(bobSeal.shareBps),
      bytesScVal(bobSeal.nullifierHex),
      bytesScVal(bobSeal.pkHex),
      bytesScVal(bobBadSig),
      proofToScVal(bobProof.proof),
    ]);
  } catch (err) {
    tamperedSigRejected = String(err).includes('Crypto') || String(err).includes('InvalidInput');
    console.log(`   ✅ Tampered ML-DSA-65 sig rejected on Testnet: ${String(err).slice(0, 120)}`);
  }

  mkdirSync(DEPLOY_DIR, { recursive: true });
  const record = {
    network: 'testnet',
    protocol: 'Protocol 30 (Bell)',
    rpcUrl: TESTNET_RPC_URL,
    deployedAt: new Date().toISOString(),
    contracts: {
      aeonRegistry: regDeploy.contractId,
      aeonVault: vaultId,
      aeonYieldPool: yieldDeploy.contractId,
      groth16Verifier: verifierDeploy.contractId,
      nativeXlmSac,
    },
    wasmHashes: {
      aeonVaultV1: upV1.wasmHashHex,
      aeonVaultV2: upV2.wasmHashHex,
      aeonRegistry: upReg.wasmHashHex,
      aeonYieldPool: upYield.wasmHashHex,
      groth16Verifier: upVerifier.wasmHashHex,
    },
    accounts: {
      owner: owner.publicKey(),
      guardian: guardian.publicKey(),
      aliceHeir: alice.publicKey(),
      bobHeir: bob.publicKey(),
    },
    beneficiaryRootHex: plan.merkleRootHex,
    transactions: {
      deployRegistry: regDeploy.hash,
      deployYieldPool: yieldDeploy.hash,
      deployGroth16Verifier: verifierDeploy.hash,
      registerTrack: txRegTrack.hash,
      fundYieldReserve: txFundReserve.hash,
      deployVault: txDeployVault.hash,
      deposit: txDeposit.hash,
      setYieldAdapter: txSetYield.hash,
      supplyToYield: txSupply.hash,
      sealBeneficiaries: txSeal.hash,
      passkeyHeartbeat: txPasskey.hash,
      proposeUpgradeV2: txPropose.hash,
      executeUpgradeV2: txExecUpgrade.hash,
      setGuardianDelayV2: txGuardianDelay.hash,
      claimEstateAlice: txClaim.hash,
    },
    metrics: {
      groth16ProveMs: proofRes.proveMs,
      alicePayoutStroops: String(txClaim.returnValue),
      claimFeeStroops: txClaim.feeCharged,
      claimLedger: txClaim.ledger,
      claimCloseTimeMs: txClaim.closeTimeMs,
      upgradeCloseTimeMs: txExecUpgrade.closeTimeMs,
      replayRejected,
      tamperedSigRejected,
    },
    demoSeals: plan.seals.map((s) => ({
      label: s.label,
      shareBps: s.shareBps,
      nullifierHex: s.nullifierHex,
      merkleRootHex: s.merkleRootHex,
      pkPreviewHex: s.pkHex.slice(0, 32) + '...',
    })),
  };

  const outPath = path.join(DEPLOY_DIR, 'testnet-latest.json');
  writeFileSync(outPath, JSON.stringify(record, null, 2));
  console.log(`\n✅ Saved full Testnet deployment & proof record to ${outPath}`);

  await terminateProver();
}

main().catch(async (err) => {
  console.error('❌ Demo failed:', err);
  await terminateProver();
  process.exit(1);
});
