import {Mark} from './Post';
import { useState } from 'react';
import { request, freighterAddress } from '@/lib/wallet';
import type { Status } from './Dashboard';
import s from './Estate.module.css';

export function Guardian() {
  const [account, setAccount] = useState(freighterAddress);
  const [vault, setVault] = useState('');
  const [state, setState] = useState<Status>();
  const [seconds, setSeconds] = useState(300);
  const [hash, setHash] = useState('');
  const [pending, wait] = useState(false);
  const [error, fail] = useState('');
  async function act(action: 'account' | 'status' | 'emergency') {
    wait(true);
    fail('');
    try {
      if (action === 'account') {
        setAccount((await request<{ address: string }>('account')).address);
        return;
      }
      if (action === 'emergency') {
        const result = await request<{ hash: string }>('emergency', { vault, seconds });
        setHash(result.hash);
      }
      setState(await request<Status>('status', { vault }));
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to inspect this vault.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className={s.grid}>
      <aside>
        <Mark/><small>Trusted contact</small>
        <h2>Guardian</h2>
        <p>
          Only the designated account can delay a payout. You cannot change the split, collect funds
          or cancel an existing payment.
        </p>
        <p>
          Use a separate profile. Share the public address below with the owner. They must assign it
          in their dashboard.
        </p>
      </aside>
      <article>
        <fieldset disabled={pending}>
          <h3>Your Testnet address</h3>
          {account ? (
            <code>{account}</code>
          ) : (
            <button onClick={() => act('account')}>Get guardian test account</button>
          )}
          <label>
            Vault ID
            <input
              value={vault}
              placeholder="C…"
              onChange={(e) => {
                setVault(e.target.value.trim());
                setState(undefined);
                fail('');
                setHash('');
              }}
            />
          </label>
          <button className={s.light} disabled={!account || !vault} onClick={() => act('status')}>
            Inspect vault
          </button>
          {state &&
            (state.guardian === account ? (
              <>
                <p>
                  Guardian confirmed · {state.remaining}s until scheduled opening. One hold per
                  owner check-in.
                </p>
                {state.claimedBps > 0 ? (
                  <p>Payments have started. Holds are closed.</p>
                ) : state.holdSecs ? (
                  <p>Hold active · {state.holdSecs}s added</p>
                ) : (
                  <>
                    <label>
                      Emergency extension
                      <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
                        <option value={300}>5 minutes</option>
                        <option value={86400}>24 hours</option>
                        <option value={604800}>7 days</option>
                      </select>
                    </label>
                    <button onClick={() => act('emergency')}>Apply emergency hold</button>
                  </>
                )}
              </>
            ) : (
              <p>This address is not the designated guardian.</p>
            ))}
        </fieldset>
        {pending && <p role="status">Waiting for Stellar…</p>}
        {hash && (
          <a href={'https://horizon-testnet.stellar.org/transactions/' + hash}>
            View hold transaction
          </a>
        )}
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
      </article>
    </section>
  );
}
