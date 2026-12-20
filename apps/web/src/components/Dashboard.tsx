import { useEffect, useState } from 'react';
import { preview } from '@/lib/money';
import type { Card } from '@/lib/cards';
import s from './Estate.module.css';
import h from './Storage.module.css';
import {
  storageHealth,
  storageLabels,
  type StorageSnapshot,
  type StorageKey,
} from '../lib/storage';

export type Status = {
  root: string;
  remaining: number;
  claimedBps: number;
  spent: boolean;
  balance: string;
  owner: string;
  enrolled: boolean;
  snapshot: string;
  remainingSnapshot?: string | null;
  lastHeartbeat: number;
  guardian: string | null;
  guardianDelay: number;
  holdSecs: number;
  seconds: number;
  storage?: StorageSnapshot | null;
  ttlLedgers: number | null;
  legacy: boolean;
};
const when = (n: number) => new Date(n * 1000).toLocaleString();
const stamp = (n: number) =>
  new Date(n * 1000).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
const colors = ['#6650ef', '#f26e60', '#228568', '#e99d20', '#b03873'];

function StorageHealth({ status }: { status: Status }) {
  const storage = status.storage ?? null;
  const health = storageHealth(storage, status.claimedBps ? 0 : status.remaining);
  const heading = {
    boundary: 'Storage at its last ledger',
    early: 'Storage may expire before unlock',
    soon: 'At most one day of storage left',
    unknown: 'Storage check incomplete',
    current: 'Storage active at last refresh',
  }[health.warning];
  return (
    <section
      className={h.health}
      data-warning={health.warning !== 'current'}
      aria-label="Storage health"
    >
      <strong>{heading}</strong>
      {health.first && (
        <span>
          Earliest known limit · {storageLabels[health.first]} · {health.ledgers?.toLocaleString()}{' '}
          ledgers
          {health.seconds !== null && (
            <>
              {' '}
              (about{' '}
              {health.seconds >= 86400
                ? (health.seconds / 86400).toFixed(1) + ' days'
                : Math.ceil(health.seconds / 3600) + ' hours'}
              )
            </>
          )}
        </span>
      )}
      {health.incomplete && (
        <span>
          Missing entries can mean an unavailable read or archived data. Refresh the vault before
          relying on this estimate.
        </span>
      )}
      {health.warning !== 'current' && !status.legacy && (
        <span>
          Use the renewal controls below to renew active entries, then refresh. Code can require
          separate maintenance.
        </span>
      )}
      {storage && (
        <details>
          <summary>Check all five entries</summary>
          <dl>
            {(Object.keys(storageLabels) as StorageKey[]).map((key) => (
              <div key={key}>
                <dt>{storageLabels[key]}</dt>
                <dd>
                  {storage.until[key] === null
                    ? 'Unknown'
                    : 'Live through ledger ' + storage.until[key].toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
          <span>
            Checked at ledger {storage.ledger.toLocaleString()}.{' '}
            {storage.secondsPerLedger
              ? 'Estimated at ' + storage.secondsPerLedger.toFixed(2) + ' seconds per ledger.'
              : 'Ledger speed unavailable.'}{' '}
            Ledger times vary. No automatic renewal. A Testnet reset can erase the vault.
          </span>
        </details>
      )}
    </section>
  );
}

export function Dashboard({
  status,
  cards,
  vault,
  execute,
  external,
}: {
  status: Status;
  cards?: Card[];
  vault: string;
  execute: (action: string, label: string, fields?: Record<string, unknown>) => void;
  external: boolean;
}) {
  const [guardian, setGuardian] = useState('');
  const [interval, changeInterval] = useState(300);
  const [grace, changeGrace] = useState(60);
  const [index, choose] = useState(0);
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  const deadline = status.lastHeartbeat + status.seconds + status.guardianDelay + status.holdSecs;
  const left = Math.max(0, Math.ceil(deadline - now));
  const alarm = Math.floor(deadline - Math.min(86400, status.seconds / 3));
  const calendar = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AEON//Testnet//EN',
    'BEGIN:VEVENT',
    'UID:' + vault + '-' + deadline + '@aeon.test',
    'DTSTAMP:' + stamp(Math.floor(now)),
    'DTSTART:' + stamp(alarm),
    'DTEND:' + stamp(alarm + 60),
    'SUMMARY:Check in to your AEON Testnet vault',
    'BEGIN:VALARM',
    'TRIGGER:PT0S',
    'ACTION:DISPLAY',
    'DESCRIPTION:Check in to AEON',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
  let offset = 0;
  const stops = cards
    ?.map((c, i) => {
      const start = offset;
      offset += c.shareBps / 100;
      return colors[i % colors.length] + ' ' + start + '% ' + offset + '%';
    })
    .join(',');
  const card = cards?.[index] ?? cards?.[0];
  return (
    <>
      <div className={s.summary}>
        <div>
          <small>Available balance</small>
          <b>{status.balance} XLM</b>
          <span>
            {status.claimedBps === 10000
              ? 'Fully distributed'
              : status.claimedBps
                ? 'Estate open'
                : left
                  ? 'Unlock in ' + left + 's'
                  : 'Check ledger for eligibility'}
          </span>
        </div>
        <div
          className={s.ring}
          style={{
            background: stops
              ? 'conic-gradient(' + stops + ')'
              : 'conic-gradient(#ffdb48 ' + status.claimedBps / 100 + '%,#9079ff 0)',
          }}
        >
          <span>
            {status.claimedBps / 100}%<small>paid</small>
          </span>
        </div>
      </div>
      {status.remainingSnapshot !== undefined &&
        status.claimedBps === 10000 &&
        status.balance !== '0' && (
          <div className={s.split}>
            <p>All shares have been paid. Only the owner can recover the extra transfer.</p>
            <button onClick={() => execute('surplus', 'Recover surplus')}>
              Return {status.balance} XLM to owner
            </button>
          </div>
        )}
      {cards && (
        <div className={s.split}>
          {cards.map((c, i) => (
            <button key={i} aria-pressed={card === c} onClick={() => choose(i)}>
              <i style={{ background: colors[i % colors.length] }} />
              {c.label} · {c.shareBps / 100}%
            </button>
          ))}
          {card && (
            <p>
              Allocation for {card.label} ·{' '}
              {preview(
                {
                  ...status,
                  balance: status.claimedBps ? status.snapshot : status.balance,
                  claimedBps: 0,
                },
                card.shareBps,
              )}{' '}
              XLM when rounded down.{' '}
              {status.remainingSnapshot === undefined
                ? 'Earlier vault rules give late transfers to the final heir.'
                : 'Late transfers stay separate for the owner after settlement.'}{' '}
              Use the deposit flow only.
            </p>
          )}
        </div>
      )}
      <dl className={s.timeline}>
        <dt>Last check-in</dt>
        <dd>{when(status.lastHeartbeat)}</dd>
        <dt>Unlock time</dt>
        <dd>{when(deadline)}</dd>
        <dt>Vault storage</dt>
        <dd>{status.ttlLedgers === null ? 'Unavailable' : status.ttlLedgers + ' ledgers left'}</dd>
      </dl>
      <StorageHealth status={status} />
      {!status.claimedBps && alarm > now && (
        <a
          download="aeon-check-in.ics"
          href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendar)}
        >
          Save a calendar reminder
        </a>
      )}
      <p>
        Local time is an estimate. Refresh for the ledger decision. Replace your calendar event
        after each check-in.
      </p>
      {status.legacy ? (
        <p>Earlier contract version. Additional recovery controls require a new vault.</p>
      ) : (
        <>
          {!status.claimedBps && (
            <details className={s.panel}>
              <summary>Timing and emergency guardian</summary>
              <p>
                An optional guardian may add a temporary hold before the first payout. They cannot
                withdraw. You can revoke their role.
              </p>
              <p>
                Guardian · {status.guardian || 'None'}
                <br />
                Current interval · {status.seconds}s<br />
                Grace · {status.guardianDelay}s<br />
                Emergency hold · {status.holdSecs}s
              </p>
              <label>
                Guardian public address
                <input
                  value={guardian}
                  placeholder="G…"
                  onChange={(e) => setGuardian(e.target.value.trim())}
                />
              </label>
              <div className={s.actions}>
                <button
                  disabled={!/^G[A-Z2-7]{55}$/.test(guardian) || guardian === status.owner}
                  onClick={() => execute('guardian', 'Guardian assigned', { guardian })}
                >
                  Assign guardian
                </button>
                {status.guardian && (
                  <button
                    className={s.light}
                    onClick={() => execute('guardian', 'Guardian removed', { guardian: null })}
                  >
                    Revoke guardian
                  </button>
                )}
              </div>
              <label>
                Check-in interval
                <select value={interval} onChange={(e) => changeInterval(+e.target.value)}>
                  {[60, 300, 86400, 604800, 2592000].map((x, i) => (
                    <option key={x} value={x}>
                      {['1 minute', '5 minutes', '1 day', '7 days', '30 days'][i]}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Changing the interval restarts the timer now. Reducing grace or revoking a hold can
                open claims immediately.{' '}
                {external
                  ? 'Use the same wallet to reconnect.'
                  : 'Disposable accounts expire after two hours.'}
              </p>
              <button
                className={s.light}
                onClick={() => execute('interval', 'Interval updated', { seconds: interval })}
              >
                Update interval
              </button>
              <label>
                Additional grace
                <select value={grace} onChange={(e) => changeGrace(+e.target.value)}>
                  {[0, 60, 3600, 86400].map((x) => (
                    <option key={x} value={x}>
                      {x} seconds
                    </option>
                  ))}
                </select>
              </label>
              <button
                className={s.light}
                onClick={() => execute('delay', 'Grace updated', { seconds: grace })}
              >
                Update grace
              </button>
            </details>
          )}
          <details className={s.panel}>
            <summary>Storage and continuity</summary>
            <p>
              Extend active vault storage before it expires. Registry, code and archived entries can
              need separate maintenance. A Testnet reset can erase a deployment.
            </p>
            <button className={s.light} onClick={() => execute('extend', 'Storage renewal')}>
              Renew storage
            </button>{' '}
            <button
              className={s.light}
              onClick={() => execute('extendRegistry', 'Registry renewal')}
            >
              Renew registry
            </button>
          </details>
        </>
      )}
    </>
  );
}
