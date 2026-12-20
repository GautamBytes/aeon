'use client';

import { useState, useEffect, useRef } from 'react';
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
import type { Card } from '@/lib/cards';
import s from './Estate.module.css';

import { Dashboard, type Status } from './Dashboard';
import { connectFreighter, disconnectFreighter, freighterAddress, request } from '@/lib/wallet';
import { payable, preview } from '@/lib/money';
import { Guardian } from './Guardian';
type Claim = Awaited<ReturnType<typeof import('@/lib/cards').prepareClaim>>;
type Review = { proof: Claim; recipient: string; state: Status };
type Receipt = { name: string; hash: string };
type View = 'welcome' | 'owner' | 'heir' | 'guardian';
type Plan = { root: string; cards: Card[] };
type Result = { hash: string; payout: string };
const short = (v: string) => v.slice(0, 7) + '…' + v.slice(-6);
const txUrl = (hash: string) => 'https://horizon-testnet.stellar.org/transactions/' + hash;
const formatShare = (bps: number) => Number((bps / 100).toFixed(2)) + '%';

const vaultKey = 'aeon.lastVault';
function savePublic(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Storage is optional. Reconnect with a public ID. */
  }
}
function recall(key: string) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}
function receiptsFor(vault: string): Receipt[] {
  try {
    const list: unknown = JSON.parse(recall('receipts.' + vault));
    return Array.isArray(list)
      ? list
          .filter((v) => typeof v?.name === 'string' && /^[a-f0-9]{64}$/.test(v.hash))
          .slice(0, 30)
      : [];
  } catch {
    return [];
  }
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
  const [external, setExternal] = useState(false);
  const [saved, setSaved] = useState('');
  const [lookup, setLookup] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [previous, setPrevious] = useState<Plan>();
  const [rehearsed, setRehearsed] = useState('');
  useEffect(() => {
    setSaved(recall(vaultKey));
    setExternal(!!freighterAddress());
  }, []);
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
  function record(name: string, hash: string, id = vault) {
    const list = [...receiptsFor(id), { name, hash }].slice(-30);
    savePublic('receipts.' + id, JSON.stringify(list));
    setHistory(list);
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
  function remember(id: string) {
    setVault(id);
    setSaved(id);
    savePublic(vaultKey, id);
  }
  async function resume(id: string) {
    const session = await request<{ address: string; vaults: string[] }>('resume');
    const selected = id.trim() || session.vaults[0];
    if (!selected)
      throw Error('No session vault found. Paste your public vault ID or open a new vault.');
    const data = await request<Status>('status', { vault: selected });
    if (
      !session.address ||
      data.owner !== session.address ||
      (!freighterAddress() && !session.vaults.includes(selected))
    )
      throw Error(
        'Use the original owner wallet or live local session. A public ID cannot restore expired disposable keys.',
      );
    setAccount(data.owner);
    remember(selected);
    setHistory(receiptsFor(selected));
    setState(data);
    setFunded(Number(data.balance) > 0 || !!data.root);
    setSealed(!!data.root);
    setPlan(undefined);
    setPrevious(undefined);
    setReplacing(false);
    setHeirs([{ label: '', percent: '' }]);
    go('owner');
  }
  async function changeWallet() {
    if (external) disconnectFreighter();
    else await connectFreighter();
    setExternal(!!freighterAddress());
    setAccount(freighterAddress());
    setVault('');
    setState(undefined);
    setHistory([]);
    setPlan(undefined);
    setPrevious(undefined);
    setReplacing(false);
    setFunded(false);
    setSealed(false);
    changeQr('');
    go('welcome');
  }
  function manage(action: string, label: string, fields: Record<string, unknown> = {}) {
    void run(label, async () => {
      const { hash } = await request<Receipt>(action, { vault, ...fields });
      record(label, hash);
      await refresh();
    });
  }
  async function restore(file: File) {
    if (!state?.root || file.size > 80000) throw Error('Use a private backup from this vault.');
    const { restoreCards } = await import('@/lib/cards');
    const data = await restoreCards(await file.text(), vault, state.root, account);
    const updated = await request<Status>('status', { vault });
    setState(updated);
    if (updated.root !== data.root) throw Error('The plan has changed. Select the latest backup.');
    setPlan(data);
    setHeirs(data.cards.map((c) => ({ label: c.label, percent: String(c.shareBps / 100) })));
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
    remember(result.vault);
    record('Vault created', result.hash, result.vault);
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
    const { hash } = await request<Receipt>('seal', {
      vault,
      root: plan.root,
      previousRoot: state?.root || '',
      shares: shares.map((h) => h.shareBps),
    });
    record(replacing ? 'Cards replaced' : 'Shares sealed', hash);
    setReplacing(false);
    setPrevious(undefined);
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
    setRehearsed('');
  }
  async function check() {
    setReview(undefined);
    setRehearsed('');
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
  async function rehearse() {
    if (!review) return;
    setRehearsed('');
    const { payout } = await request<{ payout: string }>('rehearse', {
      ...review.proof,
      recipient: review.recipient,
    });
    setRehearsed('Simulation passed for ' + payout + ' XLM. No transaction was sent.');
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
    if (preview(status, proof.shareBps) !== preview(review.state, proof.shareBps)) {
      setReview({ ...review, state: status });
      setRehearsed('');
      throw Error('Amount updated. Review the new payout before claiming.');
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
          <button aria-pressed={view === 'guardian'} onClick={() => move('guardian')}>
            Guardian
          </button>
          <a href="/lab" target="_blank" rel="noreferrer">
            Evidence lab ↗
          </a>
        </nav>
        <button
          title={
            plan || previous ? 'Save your cards and reload before switching wallets' : undefined
          }
          className={s.wallet}
          disabled={!!busy || !!plan || !!previous}
          onClick={() => run('Switching wallet', changeWallet)}
        >
          {external ? 'Disconnect Freighter' : 'Connect Freighter'}
        </button>
        <span className={s.chip}>● Stellar Testnet</span>
      </header>
      {view === 'guardian' ? (
        <Guardian />
      ) : view === 'welcome' ? (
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
                {saved && !vault && (
                  <button
                    className={s.light}
                    disabled={!!busy}
                    onClick={() => run('Restoring the ledger view', () => resume(saved))}
                  >
                    Resume vault
                  </button>
                )}
                <button className={s.light} onClick={() => move('heir')}>
                  I have a card
                </button>
              </div>
              {activity}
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
                    <p data-step={i} key={text} className={step === i + 1 ? s.active : ''}>
                      {step > i + 1 ? '✓' : i + 1} · {text}
                    </p>
                  ),
                )}
                {account && (
                  <details>
                    <summary>{external ? 'Freighter' : 'Test wallet'}</summary>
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
                      {(saved || account) && (
                        <div className={s.review}>
                          <p>Last vault · {saved ? short(saved) : 'Current account'}</p>
                          <button
                            onClick={() => run('Restoring the ledger view', () => resume(saved))}
                          >
                            Resume vault
                          </button>
                        </div>
                      )}
                      <details className={s.panel}>
                        <summary>Find a vault by public ID</summary>
                        <label>
                          Vault address
                          <input
                            value={lookup}
                            onChange={(e) => setLookup(e.target.value)}
                            placeholder="C…"
                          />
                        </label>
                        <button onClick={() => run('Reading owner records', () => resume(lookup))}>
                          Find my vault
                        </button>
                        <p>
                          Use your original Freighter account on any device. Disposable wallets work
                          only during the same active session.
                        </p>
                      </details>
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
                        {external
                          ? 'Freighter will ask you to sign with your funded Stellar Testnet account.'
                          : 'Friendbot funds a disposable Testnet account. You can resume here until the local server stops or two hours pass. Use Freighter for access across devices.'}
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
                        disabled={!payable(amount)}
                        onClick={() => run('Confirming deposit', deposit)}
                      >
                        Deposit test XLM
                      </button>
                      <p>
                        Enter 0.001 to 100 XLM. The minimum ensures every allowed share can receive
                        at least one stroop.
                      </p>
                    </>
                  )}
                  {step === 3 && (
                    <>
                      <small>03 / Allocation</small>
                      {replacing && (
                        <div className={s.review}>
                          Sealing a replacement invalidates every earlier card. Re-enter the entire
                          split and give each heir their new card. The current plan remains active
                          until confirmation.
                          <div className={s.actions}>
                            <button
                              className={s.light}
                              onClick={() => {
                                setReplacing(false);
                                setSealed(true);
                                setPlan(previous);
                                setPrevious(undefined);
                                if (previous)
                                  setHeirs(
                                    previous.cards.map((c) => ({
                                      label: c.label,
                                      percent: String(c.shareBps / 100),
                                    })),
                                  );
                              }}
                            >
                              Cancel replacement
                            </button>
                          </div>
                        </div>
                      )}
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
                          <p>Share estimates at the current balance</p>
                          {state &&
                            plan.cards.map((c) => (
                              <p key={c.label}>
                                {c.label} · {preview(state, c.shareBps)} XLM
                              </p>
                            ))}
                          <p>
                            The last claim receives the remainder. Save the private backup before
                            sealing if you need to restore printable cards. Anyone holding this file
                            controls every share.
                          </p>
                          <p>
                            <a
                              download="aeon-private-backup.json"
                              href={
                                'data:application/json;charset=utf-8,' +
                                encodeURIComponent(JSON.stringify(plan.cards.map((c) => c.qr)))
                              }
                            >
                              Save private backup
                            </a>
                          </p>
                          <button onClick={() => run('Sealing your allocation', seal)}>
                            {replacing ? 'Replace all cards' : 'Seal on Testnet'}
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {step === 4 && (
                    <>
                      <small>04 / Estate dashboard</small>
                      <h2>{state?.claimedBps === 10000 ? 'Estate settled' : 'Plan sealed'}</h2>
                      {state && (
                        <Dashboard
                          status={state}
                          cards={plan?.root === state.root ? plan.cards : undefined}
                          vault={vault}
                          external={external}
                          execute={manage}
                        />
                      )}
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
                            {!external && !state.enrolled && (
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
                      {state && !state.claimedBps && (
                        <>
                          <p>
                            {external
                              ? 'Confirm check-ins in Freighter.'
                              : 'A passkey can authorize the local owner check-in.'}{' '}
                            After the first payout the plan is locked.
                          </p>
                          <button
                            className={s.light}
                            onClick={() => {
                              setPrevious(plan);
                              setPlan(undefined);
                              setSealed(false);
                              setReplacing(true);
                              if (!plan) setHeirs([{ label: '', percent: '' }]);
                            }}
                          >
                            Edit split or replace cards
                          </button>
                        </>
                      )}
                      {state && plan && state.root === plan.root ? (
                        <>
                          <p>
                            Give each heir only their own card. Store any private backup separately.
                          </p>
                          <div className={s.actions}>
                            <button onClick={() => window.print()} className={s.light}>
                              Print private cards
                            </button>
                            <a
                              download="aeon-private-backup.json"
                              href={
                                'data:application/json;charset=utf-8,' +
                                encodeURIComponent(JSON.stringify(plan.cards.map((c) => c.qr)))
                              }
                            >
                              Save private backup
                            </a>
                          </div>
                        </>
                      ) : (
                        state && (
                          <>
                            <p>
                              Private cards are never saved in browser storage. Import your complete
                              backup to view the allocation or issue a replacement before the first
                              payout.
                            </p>
                            <label>
                              Restore private backup
                              <input
                                type="file"
                                accept=".json"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  if (file) run('Verifying the backup', () => restore(file));
                                }}
                              />
                            </label>
                          </>
                        )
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
                  Use a separate profile. Your card signs a claim for{' '}
                  {external
                    ? 'your connected Freighter wallet'
                    : 'a disposable local Testnet account'}
                  .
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
                        Paid to the Testnet account below. Save the transaction link before closing.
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
                            Expected payout · {preview(review.state, review.proof.shareBps)} XLM
                          </p>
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
                            <>
                              <div className={s.actions}>
                                <button
                                  className={s.light}
                                  onClick={() => run('Simulating the claim', rehearse)}
                                >
                                  Rehearse without paying
                                </button>
                                <button
                                  disabled={preview(review.state, review.proof.shareBps) === '0'}
                                  onClick={() => run('Confirming your payout', claim)}
                                >
                                  Claim test XLM
                                </button>
                              </div>
                              {rehearsed && <p role="status">{rehearsed}</p>}
                            </>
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
        <a href="/study" target="_blank" rel="noreferrer">
          Run a usability trial ↗
        </a>{' '}
        · Testnet only · No real assets or legal will. Disposable wallet access ends with the
        session or server. Use fictional data.{' '}
        <a href="/lab" target="_blank" rel="noreferrer">
          Inspect the technical demo ↗
        </a>
      </footer>
    </main>
  );
}
