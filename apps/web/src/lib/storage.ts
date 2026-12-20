export const storageLabels = {
  vault: 'Vault instance',
  registry: 'Registry instance',
  reference: 'Vault software reference',
  vaultCode: 'Vault code',
  registryCode: 'Registry code',
} as const;

export type StorageKey = keyof typeof storageLabels;
export type StorageSnapshot = {
  ledger: number;
  secondsPerLedger: number | null;
  until: Record<StorageKey, number | null>;
};

export function storageHealth(snapshot: StorageSnapshot | null, remainingSeconds: number) {
  let first: StorageKey | null = null;
  let ledgers = Infinity;
  let incomplete = false;
  for (const key of Object.keys(storageLabels) as StorageKey[]) {
    const end = snapshot?.until[key];
    if (end == null || !snapshot) {
      incomplete = true;
    } else if (end - snapshot.ledger < ledgers) {
      first = key;
      ledgers = Math.max(0, end - snapshot.ledger);
    }
  }
  const rate = snapshot?.secondsPerLedger;
  const seconds = first && rate ? Math.floor(rate * ledgers) : null;
  const warning =
    ledgers === 0
      ? 'boundary'
      : seconds !== null && seconds <= remainingSeconds
        ? 'early'
        : seconds !== null && seconds <= 86400
          ? 'soon'
          : incomplete || seconds === null
            ? 'unknown'
            : 'current';
  return { first, seconds, incomplete, warning, ledgers: first ? ledgers : null };
}
