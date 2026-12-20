'use client';
import { useState } from 'react';
import { Navigation, Footer } from '@/components/Orbit';
import { Friend } from '@/components/Friends';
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
      <Navigation page="study" />
      <section data-scene="study" className={s.grid}>
        <aside>
          <small>Facilitator</small>
          <h2>Field notes</h2>
          <div className={s.friend}>
            <Friend kind="study" />
          </div>
          <p>
            Can someone recover a share without help? Give them just the card and an{' '}
            <a href="/" target="_blank" rel="noreferrer">
              app link
            </a>
            .
          </p>
          <details className={s.panel}>
            <summary>Trial instructions</summary>
            <p>
              Use fictional names and separate profiles. Ask the owner to split 10 test XLM 60/40.
              Let the heir collect one share. Record mistakes and help, including incomplete
              attempts.
            </p>
            <p>Ask what happens if someone copies the card or the owner misses a check-in.</p>
          </details>
        </aside>
        <article>
          <small>Local study</small>
          <h2>Practice timer</h2>
          <p>
            For paired trials and interviews, use the{' '}
            <a href="/field-kit.html" target="_blank" rel="noreferrer">
              offline field notebook ↗
            </a>
            . It records consent, attempts and outcomes.
          </p>
          <p>
            Keep results anonymous. Never record a QR, address or name. No responses are uploaded.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!start || !consent || wait) return;
              const input = new FormData(e.currentTarget);
              input.set(
                'role',
                (e.currentTarget.elements.namedItem('role') as HTMLSelectElement).value,
              );
              const elapsed = Math.round((Date.now() - start) / 1000);
              save(
                JSON.stringify(
                  {
                    ...Object.fromEntries(input),
                    mode: 'practice',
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
              agree(false);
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
                I understand this is a practice run
              </span>
            </label>
            <label>
              Role
              <select name="role" aria-disabled={!!start} disabled={!!start}>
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
                download="aeon-practice-timer.json"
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
      <Footer />
    </main>
  );
}
