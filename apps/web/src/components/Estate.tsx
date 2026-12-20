'use client';

import { useState, useEffect, useRef } from 'react';
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
import type { Card } from '@/lib/cards';
import s from './Estate.module.css';

type Status = {
  root: string;
  remaining: number;
  claimedBps: number;
  spent: boolean;
  balance: string;
  owner: string;
  enrolled: boolean;
};
type Claim = Awaited<ReturnType<typeof import('@/lib/cards').prepareClaim>>;
type Review = { proof: Claim; recipient: string; state: Status };
type Receipt = { name: string; hash: string };
type View = 'welcome' | 'owner' | 'heir';
type Plan = { root: string; cards: Card[] };
type Result = { hash: string; payout: string };
const short = (v: string) => v.slice(0, 7) + '…' + v.slice(-6);
const txUrl = (hash: string) => 'https://horizon-testnet.stellar.org/transactions/' + hash;
const formatShare = (bps: number) => Number((bps / 100).toFixed(2)) + '%';

async function request<T>(action: string, fields: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch('/api/estate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...fields }),
  });
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error(
      'The local service is unavailable. Check the server and refresh the vault before retrying.',
    );
  const data = await res.json();
  if (!res.ok)
    throw Error(
      data.error || 'Stellar could not confirm this action. Check the ledger before retrying.',
    );
  return data;
}

function Artwork() {
  return (
    <svg className={s.art} aria-hidden="true" viewBox="0 0 500 380">
      <defs>
        <clipPath id="arch">
          <path d="M40 362V202a210 195 0 0 1 420 0v160Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#arch)">
        <rect width="500" height="380" fill="#133e39" />
        <g stroke="#d9bd83" fill="none">
          {Array.from({ length: 40 }, (_, i) => (
            <circle key={i} cx="250" cy="177" r={58 + i * 5} strokeWidth=".55" />
          ))}
        </g>
        <circle cx="250" cy="177" r="53" fill="#edc582" />
        {[0, 1, 2].map((i) => (
          <g key={i} transform={'translate(0 ' + i * 48 + ')'} fill="#133e39">
            <path
              d={
                i === 1
                  ? 'M0 190Q140 295 270 206T500 197V365H0Z'
                  : 'M0 230Q100 122 233 202T500 169V365H0Z'
              }
            />
            {Array.from({ length: 23 }, (_, j) => (
              <path
                key={j}
                d={i === 1 ? 'M0 190Q140 295 270 206T500 197' : 'M0 230Q100 122 233 202T500 169'}
                fill="none"
                stroke={i === 1 ? '#88bba4' : '#e5c995'}
                strokeWidth=".85"
                transform={'translate(0 ' + j * 3.5 + ')'}
              />
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}

async function loadCard(file: File) {
  if (file.size > 8_000_000) throw Error('Choose a smaller image or the original JSON card.');
  if (file.name.toLowerCase().endsWith('.json')) return file.text();
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader');
  prepareZXingModule({ overrides: { locateFile: () => '/api/reader' } });
  const codes = await readBarcodes(file, { formats: ['QRCode'], tryHarder: true });
  if (codes.length !== 1)
    throw Error('Choose a clear photo of exactly one card or upload its JSON file.');
  return codes[0].text;
}

export function Estate() {
  const [view, go] = useState<View>('welcome');
  const [account, setAccount] = useState('');
  const [vault, setVault] = useState('');
  const [seconds, setSeconds] = useState(60);
  const [amount, setAmount] = useState('10');
  const [funded, setFunded] = useState(false);
  const [heirs, setHeirs] = useState([
    { label: 'Alice', percent: '60' },
    { label: 'Bob', percent: '40' },
  ]);
  const [plan, setPlan] = useState<Plan>();
  const [sealed, setSealed] = useState(false);
  const [state, setState] = useState<Status>();
  const [history, setHistory] = useState<Receipt[]>([]);
  const [qr, setQr] = useState('');
  const [review, setReview] = useState<Review>();
  const [paid, setPaid] = useState<Result>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false);
  const shares = heirs.map(({ label, percent }) => ({
    label: label.trim(),
    shareBps: Math.round(Number(percent) * 100),
  }));
  const total = shares.reduce((n, h) => n + h.shareBps, 0);
  const valid =
    total === 10000 &&
    shares.every((h) => h.label && h.shareBps > 0) &&
    new Set(shares.map((h) => h.label)).size === shares.length &&
    heirs.every((h) => /^\d{1,3}(\.\d{1,2})?$/.test(h.percent));
  const step = !vault ? 1 : !funded ? 2 : !sealed ? 3 : 4;
  function move(to: View) {
    if (!lock.current) {
      setError('');
      go(to);
      window.scrollTo(0, 0);
    }
  }
  function record(name: string, hash: string) {
    setHistory((old) => [...old, { name, hash }]);
  }
  async function run(label: string, work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please retry.');
    } finally {
      lock.current = false;
      setBusy('');
    }
  }
  async function wallet() {
    const { address } = await request<{ address: string }>('account');
    if (account && address !== account)
      throw Error('This local account expired. Reload to start a fresh Testnet session.');
    setAccount(address);
    return address;
  }
  async function refresh() {
    const current = await request<Status>('status', { vault });
    if (current.owner !== account) throw Error('The owner account on the ledger has changed.');
    setState(current);
  }
  async function create() {
    await wallet();
    const result = await request<{ vault: string; hash: string }>('create', { seconds });
    setVault(result.vault);
    record('Vault created', result.hash);
  }
  async function deposit() {
    const { hash } = await request<Receipt>('deposit', { amount, vault });
    record('Deposit', hash);
    setFunded(true);
    await refresh();
  }
  async function generate() {
    const { makeCards } = await import('@/lib/cards');
    setPlan(await makeCards(shares, vault));
  }
  async function seal() {
    if (!plan) return;
    const { hash } = await request<Receipt>('seal', { vault, root: plan.root });
    record('Shares sealed', hash);
    setSealed(true);
    setState(undefined);
    await refresh();
  }
  async function enroll() {
    const { options } = await request<{
      options: Parameters<typeof startRegistration>[0]['optionsJSON'];
    }>('registerOptions', { vault });
    const response = await startRegistration({ optionsJSON: options });
    await request('register', { vault, response });
    await refresh();
  }
  async function heartbeat() {
    let response;
    if (state?.enrolled) {
      const { options } = await request<{
        options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
      }>('heartbeatOptions', { vault });
      response = await startAuthentication({ optionsJSON: options });
    }
    const { hash } = await request<Receipt>('heartbeat', { vault, response });
    record('Check-in', hash);
    await refresh();
  }
  function changeQr(value: string) {
    setReview(undefined);
    setPaid(undefined);
    setError('');
    setQr(value);
  }
  async function check() {
    setReview(undefined);
    const { prepareClaim, readCard } = await import('@/lib/cards');
    readCard(qr);
    const recipient = await wallet();
    const proof = await prepareClaim(qr, recipient);
    const status = await request<Status>('status', {
      vault: proof.vault,
      nullifier: proof.nullifierHex,
    });
    if (status.root !== proof.root)
      throw Error('This card does not match the plan sealed in this vault.');
    if (status.spent) throw Error('This share has already been claimed.');
    setReview({ proof, recipient, state: status });
  }
  async function claim() {
    if (!review) return;
    const { proof, recipient } = review;
    if ((await wallet()) !== recipient)
      throw Error('Check this card again for the current recipient.');
    const status = await request<Status>('status', {
      vault: proof.vault,
      nullifier: proof.nullifierHex,
    });
    if (status.spent || status.root !== proof.root) {
      setReview(undefined);
      throw Error('This share is spent or the plan changed.');
    }
    if (status.remaining > 0) {
      setReview({ ...review, state: status });
      return;
    }
    const result = await request<Result>('claim', { ...proof, recipient });
    setPaid(result);
    setQr('');
  }
  useEffect(() => {
    if (!review || paid || view !== 'heir' || review.state.remaining <= 0 || busy) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const state = await request<Status>('status', {
          vault: review.proof.vault,
          nullifier: review.proof.nullifierHex,
        });
        if (!active) return;
        if (state.spent || state.root !== review.proof.root) {
          setReview(undefined);
          setError('This share is spent or the plan changed.');
          return;
        }
        setReview({ ...review, state });
      } catch {
        if (active) setError('Could not refresh the unlock time. Check your card again.');
      }
    }, 4000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [review, paid, view, busy]);
  const activity = (
    <>
      {busy && (
        <p role="status" className={s.busy}>
          {busy}…
        </p>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
    </>
  );
  return (
    <main className={s.app}>
      <header className={s.top}>
        <button className={s.brand} onClick={() => move('welcome')} aria-label="AEON home">
          ◒ AEON
        </button>
        <nav>
          <button aria-pressed={view === 'owner'} onClick={() => move('owner')}>
            My vault
          </button>
          <button aria-pressed={view === 'heir'} onClick={() => move('heir')}>
            Claim a share
          </button>
          <a href="/lab" target="_blank" rel="noreferrer">
            Evidence lab ↗
          </a>
        </nav>
        <span className={s.chip}>● Stellar Testnet</span>
      </header>
      {view === 'welcome' ? (
        <>
          <section className={s.hero}>
            <div>
              <small>Digital inheritance · Testnet rehearsal</small>
              <h1>
                Leave a plan
                <br />
                they can <em>use.</em>
              </h1>
              <p>
                Set aside test XLM for the people you choose. Give each person a private card. They
                can claim their share if you stop checking in.
              </p>
              <div className={s.actions}>
                <button onClick={() => move('owner')}>
                  {vault ? 'Return to vault' : 'Create a vault'} →
                </button>
                <button className={s.light} onClick={() => move('heir')}>
                  I have a card
                </button>
              </div>
            </div>
            <Artwork />
          </section>
          <section className={s.steps}>
            {[
              ['Set your shares', 'Choose who receives what. Keep names off the public ledger.'],
              [
                'Give each heir a card',
                'Print one private QR per person. Anyone with a copy can claim it.',
              ],
              [
                'Check in to reset the clock',
                'If you miss the window, heirs can claim without your account.',
              ],
            ].map(([title, copy], i) => (
              <div key={title}>
                <small>0{i + 1}</small>
                <h3>{title}</h3>
                <p>{copy}</p>
              </div>
            ))}
          </section>
        </>
      ) : (
        <section className={s.grid}>
          {view === 'owner' ? (
            <>
              <aside>
                <small>Owner · Step {step} of 4</small>
                <h2>My vault</h2>
                {['Open a vault', 'Add test XLM', 'Choose heirs', 'Keep in touch'].map(
                  (text, i) => (
                    <p key={text} className={step === i + 1 ? s.active : ''}>
                      {step > i + 1 ? '✓' : i + 1} · {text}
                    </p>
                  ),
                )}
                {account && (
                  <details>
                    <summary>Test wallet</summary>
                    <code>{account}</code>
                  </details>
                )}
                {vault && (
                  <details>
                    <summary>Vault {short(vault)}</summary>
                    <code>{vault}</code>
                  </details>
                )}
                {state && (
                  <p>
                    Balance <strong>{state.balance} XLM</strong>
                  </p>
                )}
                {history.map((r, i) => (
                  <a
                    className={s.receipt}
                    key={i}
                    href={txUrl(r.hash)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {r.name} · {short(r.hash)} ↗
                  </a>
                ))}
              </aside>
              <article>
                <fieldset disabled={!!busy}>
                  {step === 1 && (
                    <>
                      <small>01 / Check-in interval</small>
                      <h2>When can heirs claim?</h2>
                      <p>
                        Sealing your plan starts the clock. Each check-in restarts it. Once the
                        window closes, a claim can happen immediately.
                      </p>
                      <label>
                        Time without a check-in
                        <select
                          value={seconds}
                          onChange={(e) => setSeconds(Number(e.target.value))}
                        >
                          <option value={60}>1 minute · guided demo</option>
                          <option value={20}>20 seconds · quick test</option>
                          <option value={300}>5 minutes</option>
                        </select>
                      </label>
                      <p>
                        A local, disposable Stellar account will be funded by Friendbot. This local
                        wallet expires in two hours or when the server stops. Keep this tab open.
                        Refreshing loses your draft and local controls.
                      </p>
                      <button
                        onClick={() => run('Funding a test account and opening your vault', create)}
                      >
                        Open Testnet vault
                      </button>
                    </>
                  )}
                  {step === 2 && (
                    <>
                      <small>02 / Funding</small>
                      <h2>Add test XLM</h2>
                      <p>Transfer from your disposable wallet. Only use test tokens here.</p>
                      <label>
                        Amount in XLM
                        <input
                          inputMode="decimal"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                        />
                      </label>
                      <button
                        disabled={
                          !/^\d+(\.\d{1,7})?$/.test(amount) ||
                          Number(amount) <= 0 ||
                          Number(amount) > 100
                        }
                        onClick={() => run('Confirming deposit', deposit)}
                      >
                        Deposit test XLM
                      </button>
                      <p>Up to 100 XLM per rehearsal.</p>
                    </>
                  )}
                  {step === 3 && (
                    <>
                      <small>03 / Allocation</small>
                      <h2>Who gets a share?</h2>
                      <p>
                        Use fictional names. The split must add up to 100%. Each card is a bearer
                        credential. Keep it private.
                      </p>
                      {heirs.map((h, i) => (
                        <div key={i} className={s.row}>
                          <label>
                            Name {i + 1}
                            <input
                              maxLength={36}
                              value={h.label}
                              onChange={(e) => {
                                setPlan(undefined);
                                setHeirs(
                                  heirs.map((v, j) =>
                                    j === i ? { ...v, label: e.target.value } : v,
                                  ),
                                );
                              }}
                            />
                          </label>
                          <label>
                            Share %
                            <input
                              inputMode="decimal"
                              value={h.percent}
                              onChange={(e) => {
                                setPlan(undefined);
                                setHeirs(
                                  heirs.map((v, j) =>
                                    j === i ? { ...v, percent: e.target.value } : v,
                                  ),
                                );
                              }}
                            />
                          </label>
                          <button
                            className={s.light}
                            aria-label={'Remove heir ' + (i + 1)}
                            disabled={heirs.length === 1}
                            onClick={() => {
                              setPlan(undefined);
                              setHeirs(heirs.filter((_, j) => j !== i));
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <div className={s.actions}>
                        <button
                          disabled={heirs.length >= 16}
                          className={s.light}
                          onClick={() => {
                            setPlan(undefined);
                            setHeirs([
                              ...heirs,
                              { label: 'Heir ' + (heirs.length + 1), percent: '0' },
                            ]);
                          }}
                        >
                          + Add heir
                        </button>
                        <strong>Total {formatShare(total)}</strong>
                      </div>
                      {!valid && (
                        <p>
                          Enter distinct names and positive shares with up to two decimal places
                          totaling 100%.
                        </p>
                      )}
                      {!plan ? (
                        <button
                          disabled={!valid}
                          onClick={() => run('Creating private cards', generate)}
                        >
                          Prepare cards
                        </button>
                      ) : (
                        <>
                          <p>
                            Review the split above. Sealing publishes a commitment on Stellar. Save
                            the cards below immediately after confirmation.
                          </p>
                          <button onClick={() => run('Sealing your allocation', seal)}>
                            Seal on Testnet
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {step === 4 && (
                    <>
                      <small>04 / Active plan</small>
                      <h2>Plan sealed</h2>
                      <p>
                        Give each person only their own card. If you lose your copy, this app cannot
                        recreate it.
                      </p>
                      {state && (
                        <p role="status">
                          {state.claimedBps
                            ? 'Claimed ' + formatShare(state.claimedBps)
                            : state.remaining > 0
                              ? state.remaining + ' seconds left at last refresh'
                              : 'Claim window open'}
                        </p>
                      )}
                      <div className={s.actions}>
                        <button
                          onClick={() => run('Reading the ledger', refresh)}
                          className={s.light}
                        >
                          Refresh vault
                        </button>
                        {state && !state.claimedBps && (
                          <>
                            {!state.enrolled && (
                              <button
                                className={s.light}
                                onClick={() => run('Registering passkey', enroll)}
                              >
                                Enable passkey
                              </button>
                            )}
                            <button onClick={() => run('Renewing the check-in', heartbeat)}>
                              {state.enrolled ? 'Check in with passkey' : 'Check in now'}
                            </button>
                          </>
                        )}
                      </div>
                      <p>
                        Passkeys authorize this local service to sign your owner check-in. The chain
                        verifies the owner account. After a first payout the estate stays unlocked.
                      </p>
                      {state && state.root !== plan?.root ? (
                        <p role="alert" className={s.error}>
                          Plan mismatch. Refresh the vault before sharing cards.
                        </p>
                      ) : (
                        <button
                          disabled={!state}
                          onClick={() => window.print()}
                          className={s.light}
                        >
                          Print private cards
                        </button>
                      )}
                    </>
                  )}
                </fieldset>
                {activity}
                {sealed && plan && state && state.root === plan.root && (
                  <div className={s.cards}>
                    {plan.cards.map((c: Card, i) => (
                      <section key={i}>
                        <small>AEON · Testnet only</small>
                        <h3>
                          {c.label} · {formatShare(c.shareBps)}
                        </h3>
                        <img
                          src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(c.svg)}
                          alt={'Private QR for ' + c.label}
                          width="230"
                          height="230"
                        />
                        <p>Open AEON → Claim a share. Protect this card like cash.</p>
                        <code>{vault}</code>
                        <a
                          download={'aeon-card-' + (i + 1) + '.json'}
                          href={'data:application/json;charset=utf-8,' + encodeURIComponent(c.qr)}
                        >
                          Save card {i + 1}
                        </a>
                      </section>
                    ))}
                  </div>
                )}
              </article>
            </>
          ) : (
            <>
              <aside>
                <small>Beneficiary</small>
                <h2>Claim a share</h2>
                <p>
                  Use a separate browser profile for the heir. Your card signs a claim for a fresh
                  local Testnet account.
                </p>
                <p>
                  The recipient address and share become public at payout. Your signing seed stays
                  in this browser.
                </p>
              </aside>
              <article>
                <fieldset disabled={!!busy}>
                  {paid && review ? (
                    <>
                      <small>Confirmed on Stellar</small>
                      <h2>Received {paid.payout} XLM</h2>
                      <p>
                        Paid to this session’s Testnet account. Save the transaction link before
                        closing.
                      </p>
                      <code>{review.recipient}</code>
                      <a
                        className={s.receipt}
                        href={txUrl(paid.hash)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View payout on Stellar ↗
                      </a>
                      <button onClick={() => changeQr('')}>Check another card</button>
                    </>
                  ) : (
                    <>
                      <small>Private recovery</small>
                      <h2>Read your card</h2>
                      <p>
                        Choose a JSON card or a photo of one QR. Use only AEON Testnet cards. The
                        local prover receives your proof inputs.
                      </p>
                      <label>
                        Card file
                        <input
                          type="file"
                          accept=".json,image/*"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) {
                              changeQr('');
                              run('Reading your card', async () => changeQr(await loadCard(file)));
                            }
                          }}
                        />
                      </label>
                      <label>
                        Or paste card JSON
                        <textarea
                          rows={3}
                          value={qr}
                          spellCheck={false}
                          autoComplete="off"
                          onChange={(e) => changeQr(e.target.value)}
                        />
                      </label>
                      <button
                        disabled={!qr.trim()}
                        onClick={() => run('Checking your share against the live vault', check)}
                      >
                        Check card
                      </button>
                      {review && (
                        <div className={s.review}>
                          <h3>Your share · {formatShare(review.proof.shareBps)}</h3>
                          <p>
                            Card matches the sealed plan. The vault verifies the proof and signature
                            at payout.
                          </p>
                          <details>
                            <summary>Recipient {short(review.recipient)}</summary>
                            <code>{review.recipient}</code>
                          </details>
                          {review.state.remaining > 0 ? (
                            <p role="status">
                              Waiting for check-in window · {review.state.remaining}s remaining
                            </p>
                          ) : (
                            <button onClick={() => run('Confirming your payout', claim)}>
                              Claim test XLM
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </fieldset>
                {activity}
              </article>
            </>
          )}
        </section>
      )}
      <footer>
        Testnet only · No real assets or legal will. Local wallet access ends with the session or
        server. Use fictional data.{' '}
        <a href="/lab" target="_blank" rel="noreferrer">
          Inspect the technical demo ↗
        </a>
      </footer>
    </main>
  );
}
