import { useState, type ReactNode } from 'react';
declare const AEON_ART: Record<string, string>;
export function Art({ name }: { name: string }) {
  return <img className={'art ' + name} alt="" src={AEON_ART[name]} />;
}
export type Receipt = { label: string; hash: string };
export function History({ items }: { items: Receipt[] }) {
  return items.length ? (
    <section className="receipts">
      <h2>On Stellar Testnet</h2>
      {items.map(({ label, hash }) => (
        <a
          key={hash}
          href={'https://horizon-testnet.stellar.org/transactions/' + hash}
          target="_blank"
          rel="noreferrer"
        >
          {label}
          <code>
            {hash.slice(0, 8)}…{hash.slice(-6)} ↗
          </code>
        </a>
      ))}
    </section>
  ) : null;
}
export function Shell({
  children,
  mode,
  reset,
  locked = false,
}: {
  children: ReactNode;
  mode: string;
  reset: () => void;
  locked?: boolean;
}) {
  const [ask, setAsk] = useState(false);
  return (
    <>
      <header>
        <div className="wrap">
          <span className="brand">
            <Art name="Mark" />
            aeon
          </span>
          <strong>{mode}</strong>
          <button className="link" disabled={locked} onClick={() => setAsk(true)}>
            Start over ↻
          </button>
        </div>
      </header>
      {ask && (
        <div role="alert" className="reset">
          Clear this session? Keys and unsaved cards will be lost. Ledger payments remain.
          <button onClick={() => setAsk(false)}>Keep going</button>
          <button
            onClick={() => {
              setAsk(false);
              reset();
            }}
          >
            Clear session
          </button>
        </div>
      )}
      <main className="wrap">{children}</main>
      <footer className="wrap">
        <span>Made with ♥ by Gautam</span>
        <span>Stellar Testnet only · No real assets</span>
      </footer>
    </>
  );
}
export function Split({ first, paid }: { first: number; paid: boolean[] }) {
  return (
    <div className="split">
      <div style={{ width: first + '%' }} className={paid[0] ? 'paid' : ''} />
      <div style={{ flex: 1 }} className={paid[1] ? 'paid' : ''} />
    </div>
  );
}
export function ErrorNote({ error }: { error: string }) {
  const hash = error.match(/\b[0-9a-f]{64}\b/i)?.[0];
  return error ? (
    <div className="notice" role="alert">
      {error}{' '}
      {hash && (
        <a
          target="_blank"
          rel="noreferrer"
          href={'https://horizon-testnet.stellar.org/transactions/' + hash}
        >
          Inspect transaction ↗
        </a>
      )}
    </div>
  ) : null;
}
export function problem(e: unknown) {
  return e instanceof Error && e.message.length <= 240 && !/[{}]/.test(e.message)
    ? e.message
    : 'Could not complete this step. Check the card and your Testnet connection.';
}
