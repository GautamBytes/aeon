import {
  Contract,
  Networks,
  Transaction,
  TransactionBuilder,
  rpc,
  scValToNative,
  type xdr,
} from '@stellar/stellar-sdk';
import { RequestError } from './passkey';
import { formatXlm } from './amounts';

const pending = new Map<string, { expires: number; method: string }>();

export async function prepare(
  network: rpc.Server,
  address: string,
  vault: string,
  method: string,
  args: xdr.ScVal[],
) {
  const now = Date.now();
  for (const [hash, entry] of pending) if (entry.expires < now) pending.delete(hash);
  if (pending.size >= 100)
    throw new RequestError('Too many pending wallet requests. Wait two minutes.');
  const account = await network.getAccount(address);
  const tx = new TransactionBuilder(account, {
    networkPassphrase: Networks.TESTNET,
    fee: '1000000',
  })
    .addOperation(new Contract(vault).call(method, ...args))
    .setTimeout(120)
    .build();
  const unsigned = await network.prepareTransaction(tx);
  pending.set(Buffer.from(unsigned.hash()).toString('hex'), { expires: now + 120000, method });
  return { unsigned: unsigned.toXDR() };
}

export async function submit(network: rpc.Server, address: string, signed: unknown) {
  if (typeof signed !== 'string' || signed.length > 200000)
    throw new RequestError('Invalid signed transaction.');
  const tx = new Transaction(signed, Networks.TESTNET);
  const hash = Buffer.from(tx.hash()).toString('hex');
  const entry = pending.get(hash);
  if (!entry || entry.expires < Date.now() || tx.source !== address || !tx.signatures.length)
    throw new RequestError('Wallet request expired or changed. Prepare it again.');
  pending.delete(hash);
  const result = await network.sendTransaction(tx);
  if (result.status === 'ERROR' || result.status === 'TRY_AGAIN_LATER')
    throw new RequestError('Testnet rejected the wallet transaction.');
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const receipt = await network.getTransaction(hash);
    if (receipt.status === 'FAILED')
      throw new RequestError('The wallet transaction failed on Testnet.');
    if (receipt.status !== 'SUCCESS') continue;
    if (entry.method === 'deploy_vault' && receipt.returnValue)
      return { hash, vault: String(scValToNative(receipt.returnValue)) };
    if (entry.method === 'claim_estate' && receipt.returnValue)
      return { hash, payout: formatXlm(BigInt(scValToNative(receipt.returnValue))) };
    return { hash };
  }
  throw new RequestError('Check Testnet transaction ' + hash + ' before retrying.');
}
