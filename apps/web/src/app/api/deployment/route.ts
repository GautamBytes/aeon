import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { rpc as SorobanRpc } from '@stellar/stellar-sdk';
import { TESTNET_RPC_URL, addressScVal, bytesScVal, simulateRead } from '@aeon/sdk';

export const dynamic = 'force-dynamic';

function resolveDeploymentPath(): string {
  return path.resolve(process.cwd(), '../../deployments/testnet-latest.json');
}

export async function GET() {
  try {
    const raw = readFileSync(resolveDeploymentPath(), 'utf8');
    const deployment = JSON.parse(raw);

    let liveOnChain: Record<string, unknown> | null = null;
    try {
      const server = new SorobanRpc.Server(TESTNET_RPC_URL);
      const source = deployment.accounts.owner;
      const [version, cfg, vaultCount, aliceSpent, yieldPos] = await Promise.all([
        simulateRead<number>(server, source, deployment.contracts.aeonVault, 'version'),
        simulateRead<Record<string, unknown>>(
          server,
          source,
          deployment.contracts.aeonVault,
          'get_config',
        ),
        simulateRead<bigint>(server, source, deployment.contracts.aeonRegistry, 'vault_count'),
        simulateRead<boolean>(
          server,
          source,
          deployment.contracts.aeonVault,
          'is_nullifier_spent',
          [bytesScVal(deployment.demoSeals[0].nullifierHex)],
        ),
        simulateRead<bigint>(
          server,
          source,
          deployment.contracts.aeonYieldPool,
          'position_balance',
          [addressScVal(deployment.contracts.aeonVault)],
        ),
      ]);

      liveOnChain = {
        liveCheckedAt: new Date().toISOString(),
        version,
        vaultCount: Number(vaultCount),
        rootSealed: Boolean(cfg.root_sealed),
        estateUnlocked: Boolean(cfg.estate_unlocked),
        claimedBps: Number(cfg.claimed_bps),
        guardianDelaySecs: cfg.guardian_delay_secs != null ? Number(cfg.guardian_delay_secs) : null,
        inactivitySecs: Number(cfg.inactivity_secs),
        heartbeatNonce: Number(cfg.heartbeat_nonce),
        aliceNullifierSpent: aliceSpent,
        yieldPositionBalance: String(yieldPos),
      };
    } catch {
      liveOnChain = null;
    }

    return NextResponse.json({ deployment, liveOnChain });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load deployment' },
      { status: 500 },
    );
  }
}
