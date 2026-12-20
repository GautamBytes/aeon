export function formatXlm(stroops: bigint) {
  return (String(stroops / 10000000n) + '.' + String(stroops % 10000000n).padStart(7, '0')).replace(
    /\.?0+$/,
    '',
  );
}

export function distributable(shares: unknown, balance: bigint) {
  return (
    balance >= 10000n &&
    Array.isArray(shares) &&
    shares.length > 0 &&
    shares.length <= 16 &&
    shares.every(
      (n) => Number.isSafeInteger(n) && n > 0 && n <= 10000 && balance * BigInt(n) >= 10000n,
    ) &&
    shares.reduce((a, b) => a + b, 0) === 10000
  );
}
