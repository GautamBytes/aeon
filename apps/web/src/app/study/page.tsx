'use client';
import { useState } from 'react';
import s from '@/components/Estate.module.css';

export default function Study() {
  const [start, setStart] = useState(0);
  const [wait, setWait] = useState(0);
  const [idle, setIdle] = useState(0);
  const [data, save] = useState('');
  const [assists, help] = useState(0);
  const [consent, agree] = useState(false);
  return (
    <main className={s.app}>
      <header className={s.top}>
        <a href="/">◒ AEON</a>Usability study · local only
      </header>
      <section className={s.grid}>
        <aside>
          <small>Facilitator</small>
          <h2>Can someone recover a share unaided?</h2>
          <p>
            Use a new profile and fictional data. Open the{' '}
            <a target="_blank" href="/" rel="noreferrer">
              test app
            </a>{' '}
            in another tab. Record the first attempt, including failures.
          </p>
          <p>
            Owner task: leave 60% of 10 test XLM to one person and 40% to another. Heir task:
            recover your share with only the private card and app address. Ask each person what
            happens if someone copies a card or misses a check-in.
          </p>
          <p>
            Keep the results anonymous. Never record a QR, wallet address or name. No responses are
            uploaded.
          </p>
        </aside>
        <article>
          <h3>Trial record</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const input = new FormData(e.currentTarget);
              const elapsed = Math.round((Date.now() - start) / 1000);
              save(
                JSON.stringify(
                  {
                    ...Object.fromEntries(input),
                    consent,
                    elapsedSeconds: elapsed,
                    ledgerWaitSeconds: Math.round(idle / 1000),
                    assists,
                  },
                  null,
                  2,
                ),
              );
              setStart(0);
            }}
          >
            <label>
              <span>
                <input
                  style={{ width: 'auto' }}
                  type="checkbox"
                  checked={consent}
                  disabled={!!start}
                  onChange={(e) => agree(e.target.checked)}
                />{' '}
                Participant agrees to anonymous measurement
              </span>
            </label>
            <label>
              Role
              <select name="role">
                <option>Owner</option>
                <option>Heir</option>
              </select>
            </label>
            {!start ? (
              <button
                key="start"
                type="button"
                disabled={!consent}
                onClick={() => {
                  setStart(Date.now());
                  help(0);
                  setIdle(0);
                  save('');
                }}
              >
                Start trial
              </button>
            ) : (
              <>
                <div className={s.actions}>
                  <button
                    className={s.light}
                    type="button"
                    onClick={() => {
                      if (wait) {
                        setIdle(idle + Date.now() - wait);
                        setWait(0);
                      } else setWait(Date.now());
                    }}
                  >
                    {wait ? 'End ledger wait' : 'Start ledger wait'}
                  </button>
                  <button type="button" className={s.light} onClick={() => help(assists + 1)}>
                    Record help ({assists})
                  </button>
                </div>
                <label>
                  Outcome
                  <select name="result">
                    <option>Incomplete</option>
                    <option>Correct payment verified</option>
                    <option>Cards distributed</option>
                    <option>Wrong amount</option>
                  </select>
                </label>
                <label>
                  First obstacle
                  <select name="obstacle">
                    <option>None</option>
                    <option>Wallet</option>
                    <option>Allocation</option>
                    <option>Recovery card</option>
                    <option>Timer</option>
                    <option>Payment</option>
                    <option>Other</option>
                  </select>
                </label>
                {['Understood bearer risk', 'Understood inactivity'].map((k) => (
                  <label key={k}>
                    <span>
                      <input type="checkbox" style={{ width: 'auto' }} name={k} /> {k}
                    </span>
                  </label>
                ))}
                <button key="finish" type="submit" disabled={!!wait}>
                  Finish trial
                </button>
              </>
            )}
          </form>
          {data && (
            <>
              <pre style={{ whiteSpace: 'pre-wrap' }}>{data}</pre>
              <a
                href={'data:application/json;charset=utf-8,' + encodeURIComponent(data)}
                download="anonymous-trial.json"
              >
                Download record
              </a>{' '}
              ·{' '}
              <button
                className={s.light}
                onClick={() => {
                  agree(false);
                  save('');
                }}
              >
                Clear
              </button>
            </>
          )}
        </article>
      </section>
    </main>
  );
}
