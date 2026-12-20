export function stroops(value: string) {
  if (!/^\d{1,25}(\.\d{1,7})?$/.test(value)) throw Error('Invalid XLM value');
  const [units, digits = ''] = value.split('.');
  return BigInt(units + digits.padEnd(7, '0'));
}
export function payable(value: string) {
  if (!/^\d{1,3}(\.\d{1,7})?$/.test(value)) return false;
  const n = stroops(value);
  return n >= 10000n && n <= 1000000000n;
}
export function preview(s: { balance: string; snapshot: string; claimedBps: number; remainingSnapshot?: string | null }, bps: number) {
  const base = stroops(s.claimedBps ? s.snapshot : s.balance);
  let amount = (base * BigInt(bps)) / 10000n;
  if (s.claimedBps && s.claimedBps + bps === 10000 && s.remainingSnapshot !== null)
    amount = stroops(s.remainingSnapshot ?? s.balance);
  return (String(amount / 10000000n) + '.' + String(amount % 10000000n).padStart(7, '0')).replace(
    /\.?0+$/,
    '',
  );
}
