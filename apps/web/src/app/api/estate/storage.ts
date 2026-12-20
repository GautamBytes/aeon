import { Address, Contract, rpc, xdr } from '@stellar/stellar-sdk';
import { retryRpcRead } from '@aeon/sdk';
import type { StorageSnapshot } from '../../../lib/storage';

function codeKey(hash: Uint8Array) {
  return xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash }));
}

export async function inspectStorage(
  network: rpc.Server,
  vault: string,
  owner: string,
  track: string,
): Promise<StorageSnapshot> {
  const instance = new Contract(vault).getFootprint();
  const registry = new Contract(owner).getFootprint();
  const reference = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(owner).toScAddress(),
      durability: xdr.ContractDataDurability.persistent,
      key: xdr.ScVal.scvExecutableTag(track),
    }),
  );
  const initial = await retryRpcRead(() => network.getLedgerEntries(instance, registry, reference));
  const rows = new Map(initial.entries.map((row) => [row.key.toXDR('base64'), row]));
  const get = (key: xdr.LedgerKey) => rows.get(key.toXDR('base64'));
  const registryEntry = get(registry)?.val;
  const trackEntry = get(reference)?.val;
  const cfg = registryEntry?.type === 'contractData' ? registryEntry.contractData.val : undefined;
  const executable = cfg?.type === 'scvContractInstance' ? cfg.instance.executable : undefined;
  const value = trackEntry?.type === 'contractData' ? trackEntry.contractData.val : undefined;
  const registryCode =
    executable?.type === 'contractExecutableWasm'
      ? codeKey(executable.wasmHash.toXdrObject())
      : null;
  const vaultCode = value?.type === 'scvBytes' ? codeKey(value.bytes.toXdrObject()) : null;
  const keys = [registryCode, vaultCode].filter((k) => k !== null);
  const [codes, sample] = await Promise.all([
    keys.length ? retryRpcRead(() => network.getLedgerEntries(...keys)).catch(() => null) : null,
    network
      .getLedgers({
        startLedger: Math.max(1, initial.latestLedger - 120),
        pagination: { limit: 1 },
      })
      .catch(() => null),
  ]);
  const earlier = sample?.ledgers[0];
  const rate =
    sample && earlier
      ? (sample.latestLedgerCloseTime - Number(earlier.ledgerCloseTime)) /
        (sample.latestLedger - earlier.sequence)
      : NaN;
  for (const entry of codes?.entries ?? []) rows.set(entry.key.toXDR('base64'), entry);
  const expiry = (key: xdr.LedgerKey | null) =>
    key ? (get(key)?.liveUntilLedgerSeq ?? null) : null;
  return {
    ledger: Math.max(initial.latestLedger, codes?.latestLedger ?? 0),
    secondsPerLedger: Number.isFinite(rate) && rate > 0 ? rate : null,
    until: {
      vault: expiry(instance),
      registry: expiry(registry),
      reference: expiry(reference),
      vaultCode: expiry(vaultCode),
      registryCode: expiry(registryCode),
    },
  };
}
