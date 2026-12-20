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
export function preview(s: { balance: string; snapshot: string; claimedBps: number }, bps: number) {
  const base = stroops(s.claimedBps ? s.snapshot : s.balance);
  const amount = s.claimedBps + bps === 10000 ? stroops(s.balance) : (base * BigInt(bps)) / 10000n;
  return (String(amount / 10000000n) + '.' + String(amount % 10000000n).padStart(7, '0')).replace(
    /\.?0+$/,
    '',
  );
}
