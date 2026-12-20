'use client';

import { useState, useEffect, useRef } from 'react';
import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
import {
  ProtectionSetup,
  Unlock,
  Delivery,
  RestoreBackup,
  checkSettings,
  plainSettings,
  protectPlan,
  isProtected,
  isBackup,
  needsKeyFile,
  type Settings,
  type Bundle,
} from './Protection';
import type { Card } from '@/lib/cards';
import s from './Estate.module.css';

import { Dashboard, type Status } from './Dashboard';
import { connectVarial, disconnectVarial, varialAddress, request } from '@/lib/wallet';
import { payable, preview } from '@/lib/money';
import { Courier, PostIcon } from './Post';
import { Navigation, Footer, Badge } from './Orbit';
import { Friend } from './Friends';
import { Story } from './Story';
import { Guardian } from './Guardian';
type Claim = Awaited<ReturnType<typeof import('@/lib/cards').prepareClaim>>;
type Review = { proof: Claim; recipient: string; state: Status };
type Receipt = { name: string; hash: string };
type View = 'welcome' | 'owner' | 'heir' | 'guardian';
const hosted = process.env.NEXT_PUBLIC_AEON_STATIC === '1';
const paths: Record<View, string> = {
  welcome: './',
  owner: 'vault/',
  heir: 'claim/',
  guardian: 'guardian/',
};
function activeView(): View {
  const path = location.pathname;
  return (
    (Object.keys(paths) as View[]).find(
      (key) => new URL(paths[key], document.baseURI).pathname === path,
    ) ?? 'welcome'
  );
}
type Plan = { root: string; cards: Card[]; bundle?: Bundle };
async function prepareExports(data: Plan, bundle?: Bundle): Promise<Plan> {
  if (!bundle) return data;
  if (bundle.cards.length !== data.cards.length || !isBackup(bundle.backup))
    throw Error('Incomplete protected backup.');
  const QRCode = (await import('qrcode')).default;
  const cards = await Promise.all(
    data.cards.map(async ({ label, shareBps }, i) => {
      const qr = bundle.cards[i].text;
      if (!isProtected(qr)) throw Error('Invalid protected card.');
      const svg = await QRCode.toString(qr, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' });
      return { label, shareBps, qr, svg };
    }),
  );
  return { root: data.root, cards, bundle };
}
function BackupLink({ plan }: { plan: Plan }) {
  const text = plan.bundle ? plan.bundle.backup : JSON.stringify(plan.cards.map((c) => c.qr));
  return (
    <a
      download={plan.bundle ? 'aeon-private-backup-protected.json' : 'aeon-private-backup.json'}
      href={'data:application/json;charset=utf-8,' + encodeURIComponent(text)}
    >
      Save private backup
    </a>
  );
}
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

async function loadCard(file: File) {
  if (file.name.toLowerCase().endsWith('.json')) {
    if (file.size > 16_384) throw Error('Choose one individual JSON card, not a backup.');
    return file.text();
  }
  if (file.size > 25_000_000) throw Error('Choose a photo under 25 MB or the original JSON card.');
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader');
  prepareZXingModule({
    overrides: {
      locateFile: () =>
        hosted ? new URL('app/zxing_reader.wasm', document.baseURI).href : '/api/reader',
    },
  });
  const scan = (input: File | ImageData) =>
    readBarcodes(input, { formats: ['QRCode'], tryHarder: true });
  let codes = await scan(file);
  if (!codes.length) {
    const bitmap = await createImageBitmap(file);
    try {
      const edge = Math.max(bitmap.width, bitmap.height);
      for (const target of [1600, 1000]) {
        if (edge <= target) continue;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((bitmap.width * target) / edge));
        canvas.height = Math.max(1, Math.round((bitmap.height * target) / edge));
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        codes = await scan(ctx.getImageData(0, 0, canvas.width, canvas.height));
        if (codes.length) break;
      }
    } finally {
      bitmap.close();
    }
  }
  if (codes.length !== 1)
    throw Error('Choose a clear photo of exactly one card or upload its JSON file.');
  return codes[0].text;
}

export function Estate() {
  const [view, go] = useState<View>(() => (hosted ? activeView() : 'welcome'));
  const [watch, setWatch] = useState<{ id: string; data: Status }>();
  function route(to: View) {
    if (hosted && activeView() !== to)
      window.history.pushState(null, '', new URL(paths[to], document.baseURI));
    go(to);
  }
  const [account, setAccount] = useState('');
  const [vault, setVault] = useState('');
  const [seconds, setSeconds] = useState(60);
  const [amount, setAmount] = useState('10');
  const [funded, setFunded] = useState(false);
  const [checkingDeposit, checkDeposit] = useState(false);
  const [heirs, setHeirs] = useState([
    { label: 'Alice', percent: '60' },
    { label: 'Bob', percent: '40' },
  ]);
  const [settings, setSettings] = useState<Settings>(plainSettings);
  const [backupText, setBackupText] = useState('');
  const [opened, setOpened] = useState(false);
  const revision = useRef(0);
  function resetProtection() {
    revision.current++;
    setBackupText('');
    setSettings(plainSettings);
  }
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
    setExternal(!!varialAddress());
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
      if (to !== view) {
        resetProtection();
        if (view === 'heir') changeQr('');
      }
      route(to);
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
    if (hosted && (!session.address || session.address !== data.owner)) {
      setWatch({ id: selected, data });
      route('owner');
      return;
    }
    setWatch(undefined);
    if (
      !session.address ||
      data.owner !== session.address ||
      (!varialAddress() && !session.vaults.includes(selected))
    )
      throw Error(
        'Use the original owner wallet or live local session. A public ID cannot restore expired disposable keys.',
      );
    resetProtection();
    setAccount(data.owner);
    remember(selected);
    setHistory(receiptsFor(selected));
    setState(data);
    checkDeposit(false);
    setFunded(Number(data.balance) > 0 || !!data.root);
    setSealed(!!data.root);
    setPlan(undefined);
    setPrevious(undefined);
    setReplacing(false);
    setHeirs([{ label: '', percent: '' }]);
    route('owner');
  }
  async function changeWallet() {
    if (external) disconnectVarial();
    else await connectVarial();
    resetProtection();
    setWatch(undefined);
    setExternal(!!varialAddress());
    setAccount(varialAddress());
    setVault('');
    setState(undefined);
    setHistory([]);
    setPlan(undefined);
    setPrevious(undefined);
    setReplacing(false);
    checkDeposit(false);
    setFunded(false);
    setSealed(false);
    changeQr('');
    route('welcome');
  }
  function manage(action: string, label: string, fields: Record<string, unknown> = {}) {
    void run(label, async () => {
      const { hash } = await request<Receipt>(action, { vault, ...fields });
      record(label, hash);
      await refresh();
    });
  }
  async function restore(file: File) {
    resetProtection();
    if (!state?.root || file.size > 262144) throw Error('Use a private backup from this vault.');
    const text = await file.text();
    if (isBackup(text)) {
      setBackupText(text);
      return;
    }
    await verifyBackup(text);
  }
  async function verifyBackup(text: string, bundle?: Bundle) {
    if (!state?.root) throw Error('Use a private backup from this vault.');
    const { restoreCards } = await import('@/lib/cards');
    const data = await prepareExports(await restoreCards(text, vault, state.root, account), bundle);
    const updated = await request<Status>('status', { vault });
    setState(updated);
    if (updated.root !== data.root) throw Error('The plan has changed. Select the latest backup.');
    resetProtection();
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
    setWatch(undefined);
    await wallet();
    const result = await request<{ vault: string; hash: string }>('create', { seconds });
    remember(result.vault);
    record('Vault created', result.hash, result.vault);
  }
  async function deposit() {
    const before = await request<Status>('status', { vault });
    if (before.owner !== account) throw Error('Reconnect the owner before funding.');
    if (Number(before.balance) > 0) {
      setState(before);
      setFunded(true);
      setSealed(!!before.root);
      throw Error('The vault already has a balance. No second deposit was sent.');
    }
    checkDeposit(true);
    const { hash } = await request<Receipt>('deposit', { amount, vault });
    checkDeposit(false);
    record('Deposit', hash);
    setFunded(true);
    await refresh();
  }
  async function generate() {
    checkSettings(settings);
    const { makeCards } = await import('@/lib/cards');
    const original = await makeCards(shares, vault);
    const bundle = await protectPlan(
      original.cards.map((c) => c.qr),
      settings,
    );
    setPlan(await prepareExports(original, bundle));
    setSettings({ ...plainSettings, enabled: settings.enabled, twoPart: settings.twoPart });
  }
  async function seal() {
    if (!plan) return;
    try {
      const { hash } = await request<Receipt>('seal', {
        vault,
        root: plan.root,
        previousRoot: state?.root || '',
        shares: shares.map((h) => h.shareBps),
      });
      record(replacing ? 'Cards replaced' : 'Shares sealed', hash);
    } catch (error) {
      // A lost HTTP acknowledgement may follow a successful on-chain seal.
      const confirmed = await request<Status>('status', { vault }).catch(() => null);
      if (confirmed?.root !== plan.root || confirmed.owner !== account) throw error;
      setState(confirmed);
      setReplacing(false);
      setPrevious(undefined);
      setSealed(true);
      return;
    }
    setReplacing(false);
    setPrevious(undefined);
    setSealed(true);
    setState(undefined);
    await refresh();
  }
  async function enroll() {
    if (hosted) {
      const { enrollDevice } = await import('../../hosted/passkey');
      await enrollDevice(vault, account);
      await refresh();
      return;
    }
    const { options } = await request<{
      options: Parameters<typeof startRegistration>[0]['optionsJSON'];
    }>('registerOptions', { vault });
    const response = await startRegistration({ optionsJSON: options });
    await request('register', { vault, response });
    await refresh();
  }
  async function heartbeat() {
    let response;
    if (!hosted && state?.enrolled) {
      const { options } = await request<{
        options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
      }>('heartbeatOptions', { vault });
      response = await startAuthentication({ optionsJSON: options });
    }
    const { hash } = await request<Receipt>('heartbeat', { vault, response });
    record('Check-in', hash);
    await refresh();
  }
  function changeQr(value: string, unlocked = false) {
    revision.current++;
    setOpened(unlocked);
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
    const result = await request<Result>('claim', {
      ...proof,
      recipient,
      reviewedAmount: preview(status, proof.shareBps),
    });
    setOpened(false);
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
  useEffect(() => {
    const selected = new URLSearchParams(location.search).get('view');
    if (hosted) {
      if (selected === 'owner' || selected === 'heir' || selected === 'guardian') {
        window.history.replaceState(null, '', new URL(paths[selected], document.baseURI));
        go(selected);
      }
      return;
    }
    if (selected === 'owner' || selected === 'heir' || selected === 'guardian') {
      go(selected);
      window.history.replaceState(window.history.state, '', '/');
    }
  }, []);
  useEffect(() => {
    if (!hosted) return;
    function pop() {
      if (lock.current) {
        window.history.pushState(null, '', new URL(paths[view], document.baseURI));
        return;
      }
      move(activeView());
    }
    function protect(e: BeforeUnloadEvent) {
      if (busy || plan || previous || (!external && vault && state?.claimedBps !== 10000)) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener('popstate', pop);
    window.addEventListener('beforeunload', protect);
    return () => {
      window.removeEventListener('popstate', pop);
      window.removeEventListener('beforeunload', protect);
    };
  }, [view, busy, plan, previous, external, vault, state]);
  const [drag, setDrag] = useState(false);
  function importFile(file?: File) {
    if (!file || lock.current) return;
    changeQr('');
    void run('Reading your card', async () => changeQr(await loadCard(file)));
  }
  const currentRevision = revision.current;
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
          {error.match(/\b[a-f0-9]{64}\b/)?.map((hash) => (
            <a key={hash} href={txUrl(hash)} target="_blank" rel="noreferrer">
              {' '}
              Check this transaction on Testnet ↗
            </a>
          ))}
        </p>
      )}
    </>
  );
  return (
    <main className={s.app} data-home={view === 'welcome'}>
      <Navigation page={view} move={move}>
        <button
          title={
            plan || previous ? 'Save your cards and reload before switching wallets' : undefined
          }
          disabled={!!busy || !!plan || !!previous}
          onClick={() => run('Switching wallet', changeWallet)}
        >
          <Badge name="wallet" />
          {external ? 'Disconnect Varial' : 'Connect Varial'}
        </button>
      </Navigation>
      {view === 'guardian' ? (
        <Guardian />
      ) : view === 'welcome' ? (
        <>
          <section className={s.hero}>
            <div>
              <small className={s.tag}>Digital inheritance on Stellar</small>
              <h1 aria-label="A little love, for later.">
                <span aria-hidden="true">
                  {Array.from('A little love,').map((c, i) => (
                    <span className={s.glyph} key={i}>
                      {c === ' ' ? ' ' : c}
                    </span>
                  ))}
                </span>
                <br />
                <em aria-hidden="true">
                  for later.
                  <svg viewBox="0 0 360 26" preserveAspectRatio="none">
                    <path
                      d="M5 19Q133 -2 351 10Q300 10 246 21"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </em>
              </h1>
              <p>
                Set aside test XLM for people you love. Give each person a private card to claim
                their share if you stop checking in.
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
              {hosted ? (
                <Story />
              ) : (
                <a className={s.quick} href="/portable/try.html" target="_blank" rel="noreferrer">
                  Try the 90-second rehearsal ↗
                </a>
              )}
              {activity}
            </div>
            <Courier />
          </section>
          <section className={s.steps} aria-label="How it works">
            {[
              ['Set your shares', 'Choose who receives what. Keep names off the public ledger.'],
              [
                'Give each heir a card',
                'Print one card per person. Add a separate code for protection.',
              ],
              [
                'Check in to reset the clock',
                'If you miss the window, heirs can claim without your account.',
              ],
            ].map(([title, copy], i) => (
              <div key={title}>
                <div className={s.stamp}>
                  <PostIcon index={i} />
                  <small>Step 0{i + 1}</small>
                </div>
                <h3>{title}</h3>
                <p>{copy}</p>
              </div>
            ))}
          </section>
        </>
      ) : (
        <section key={view} data-scene={view} data-phase={step} className={s.grid}>
          {view === 'owner' ? (
            <>
              <aside>
                <small>Owner · Step {step} of 4</small>
                <h2>My vault</h2>
                <div className={s.friend} key={step}>
                  <Friend
                    kind={
                      step === 1 ? 'clock' : step === 2 ? 'coins' : step === 3 ? 'mail' : 'safe'
                    }
                  />
                </div>
                <ol className={s.progress} aria-label="Vault setup">
                  {['Open vault', 'Fund it', 'Set shares', 'Check in'].map((text, i) => (
                    <li
                      key={text}
                      aria-current={step === i + 1 ? 'step' : undefined}
                      data-done={step > i + 1}
                    >
                      <span>{step > i + 1 ? '✓' : i + 1}</span>
                      {text}
                    </li>
                  ))}
                </ol>
                {account && (
                  <details>
                    <summary>{external ? 'Varial' : 'Test wallet'}</summary>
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
              <article key={view === 'owner' ? step : paid ? 'paid' : 'claim'}>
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
                      {watch && (
                        <div className={s.review}>
                          <h3>Read-only vault</h3>
                          <code>{watch.id}</code>
                          <p>
                            {watch.data.balance} XLM remaining ·{' '}
                            {formatShare(watch.data.claimedBps)} claimed
                          </p>
                          <p>
                            A public ID cannot restore a temporary key. Reconnect the original
                            Varial account to manage its vault.
                          </p>
                          <button
                            onClick={() => run('Refreshing the ledger', () => resume(watch.id))}
                          >
                            Refresh view
                          </button>
                        </div>
                      )}
                      <h2>When can heirs claim?</h2>
                      <p>
                        Sealing your plan starts the clock. Each check-in restarts it. Once the
                        window closes, a claim can happen immediately.
                      </p>
                      <div
                        className={s.durations}
                        role="group"
                        aria-label="Time without a check-in"
                      >
                        {(
                          [
                            [20, '20 sec', 'Quick test'],
                            [60, '1 min', 'Guided demo'],
                            [300, '5 min', 'Take it slow'],
                          ] as const
                        ).map(([value, time, label]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={seconds === value}
                            onClick={() => setSeconds(value)}
                          >
                            <Badge name="time" />
                            <strong>{time}</strong>
                            <span>{label}</span>
                          </button>
                        ))}
                      </div>
                      <p className={s.tip}>
                        {external
                          ? 'Confirm transactions in your funded Varial Testnet wallet.'
                          : hosted
                            ? 'Free test XLM from Friendbot. This tab holds your temporary wallet. Closing or reloading it loses the key. Connect Varial first for ongoing control.'
                            : 'Friendbot provides free test XLM. This temporary wallet lasts two hours or until the server stops. For access on another device, connect Varial.'}
                      </p>
                      <button
                        onClick={() => run('Funding a test account and opening your vault', create)}
                      >
                        Open Testnet vault <span aria-hidden="true">↗</span>
                      </button>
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
                          Use your original Varial account on any device. Disposable wallets work
                          only during the same active session.
                        </p>
                      </details>
                    </>
                  )}
                  {step === 2 && (
                    <>
                      <small>02 / Funding</small>
                      <h2>Add test XLM</h2>
                      <p>
                        Choose an amount from your {external ? 'Varial' : 'temporary'} Testnet
                        wallet.
                      </p>
                      <label>
                        Amount in XLM
                        <input
                          className={s.money}
                          inputMode="decimal"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                        />
                      </label>
                      <div className={s.amounts}>
                        {['5', '10', '25', '50'].map((n) => (
                          <button
                            key={n}
                            aria-pressed={amount === n}
                            type="button"
                            onClick={() => setAmount(n)}
                          >
                            {n} XLM
                          </button>
                        ))}
                      </div>
                      <button
                        disabled={checkingDeposit || !payable(amount)}
                        onClick={() => run('Confirming deposit', deposit)}
                      >
                        Deposit test XLM
                      </button>
                      {checkingDeposit && !busy && (
                        <div className={s.review}>
                          <p>
                            Confirmation was interrupted. Check the ledger before retrying. This
                            check never sends funds.
                          </p>
                          <button
                            className={s.light}
                            onClick={() =>
                              run('Checking deposit', async () => {
                                const status = await request<Status>('status', { vault });
                                if (status.owner !== account)
                                  throw Error('Use the original wallet.');
                                setState(status);
                                setFunded(Number(status.balance) > 0);
                                setSealed(!!status.root);
                                checkDeposit(false);
                                if (Number(status.balance) === 0)
                                  throw Error(
                                    'No balance visible yet. Wait for pending transactions before retrying.',
                                  );
                              })
                            }
                          >
                            Check deposit status
                          </button>
                        </div>
                      )}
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
                                resetProtection();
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
                        Use fictional names. The split must add up to 100%. Keep each card private.
                      </p>
                      <div
                        className={s.chart}
                        aria-label={'Allocation total ' + formatShare(total)}
                      >
                        {shares.map((h, i) => (
                          <span
                            key={i}
                            style={{
                              width: Math.max(0, (h.shareBps / Math.max(100, total)) * 100) + '%',
                            }}
                          />
                        ))}
                      </div>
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
                        <>
                          <ProtectionSetup value={settings} onChange={setSettings} />
                          <button
                            disabled={!valid}
                            onClick={() => run('Creating private cards', generate)}
                          >
                            Prepare cards
                          </button>
                        </>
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
                            The first claim fixes the payout balance. Do not send tokens directly to
                            this address after payouts start. Save your backup before sealing to
                            reprint cards later.{' '}
                            {plan.bundle
                              ? 'Keep the backup passphrase safe and deliver each unlock code separately.'
                              : 'Anyone holding this file controls every share.'}
                          </p>
                          <p>
                            <BackupLink plan={plan} />
                          </p>
                          <Delivery
                            key={plan.root}
                            bundle={plan.bundle}
                            labels={plan.cards.map((c) => c.label)}
                          />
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
                              ? 'Confirm check-ins in Varial.'
                              : hosted
                                ? 'An optional device prompt checks your approval in this tab. Your temporary wallet signs. The passkey cannot restore the wallet.'
                                : 'A passkey can authorize the local owner check-in.'}{' '}
                            After the first payout the plan is locked.
                          </p>
                          <button
                            className={s.light}
                            onClick={() => {
                              resetProtection();
                              if (plan?.bundle) {
                                setSettings({
                                  ...plainSettings,
                                  enabled: true,
                                  twoPart: plan.bundle.cards.some((c) => needsKeyFile(c.text)),
                                });
                              }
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
                          <Delivery
                            key={plan.root}
                            bundle={plan.bundle}
                            labels={plan.cards.map((c) => c.label)}
                          />
                          <div className={s.actions}>
                            <button onClick={() => window.print()} className={s.light}>
                              Print private cards
                            </button>
                            <BackupLink plan={plan} />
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
                            {backupText && (
                              <RestoreBackup
                                key={backupText}
                                text={backupText}
                                onOpen={(original, bundle) => {
                                  if (currentRevision !== revision.current) return;
                                  return run('Verifying the backup', () =>
                                    verifyBackup(JSON.stringify(original), bundle),
                                  );
                                }}
                              />
                            )}
                          </>
                        )
                      )}
                    </>
                  )}
                </fieldset>
                {activity}
                {sealed && plan && state && state.root === plan.root && (
                  <div className={s.cards} data-protected={!!plan.bundle}>
                    {plan.cards.map((c: Card, i) => (
                      <section key={i}>
                        <small>AEON · Testnet only</small>
                        <h3>
                          {plan.bundle
                            ? 'Protected card ' + (i + 1)
                            : c.label + ' · ' + formatShare(c.shareBps)}
                        </h3>
                        <img
                          src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(c.svg)}
                          alt={
                            'Private QR for ' +
                            (plan.bundle ? 'protected card ' + (i + 1) : c.label)
                          }
                          width="230"
                          height="230"
                        />
                        <p>
                          Open AEON → Claim a share.{' '}
                          {plan.bundle
                            ? 'Use the separate unlock code and any required key file.'
                            : 'Protect this card like cash.'}
                        </p>
                        {!plan.bundle && <code>{vault}</code>}
                        <a
                          download={
                            (plan.bundle ? 'aeon-card-protected-' : 'aeon-card-') +
                            (i + 1) +
                            '.json'
                          }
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
                <div className={s.friend}>
                  <Friend kind={paid ? 'coins' : 'mail'} />
                </div>
                <p>
                  Use a separate profile. Your card signs a claim for{' '}
                  {external ? 'your connected Varial wallet' : 'a disposable local Testnet account'}
                  .
                </p>
                <p>
                  {hosted &&
                    !external &&
                    'Closing or refreshing this tab discards the temporary receiving key. '}
                  The recipient address and share become public at payout. Your signing seed stays
                  in this browser.
                </p>
              </aside>
              <article key={paid ? 'paid' : 'claim'}>
                <fieldset disabled={!!busy}>
                  {paid && review ? (
                    <>
                      <small className={s.paid}>✓ Confirmed on Stellar</small>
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
                        Choose a JSON card or a photo of one QR (up to 25 MB). Use only AEON Testnet
                        cards.{' '}
                        {hosted
                          ? 'Your browser creates the proof here.'
                          : 'The local prover receives your proof inputs.'}
                      </p>
                      <label
                        className={s.drop}
                        data-drag={drag}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDrag(true);
                        }}
                        onDragLeave={() => setDrag(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDrag(false);
                          importFile(e.dataTransfer.files[0]);
                        }}
                      >
                        <Badge name="upload" />
                        <strong>{qr ? 'Choose a different card' : 'Drop your card here'}</strong>
                        <span>
                          or <u>browse files</u> · QR image or JSON
                        </span>
                        <input
                          type="file"
                          aria-label="Card file"
                          accept=".json,image/*"
                          onChange={(e) => {
                            importFile(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {opened ? (
                        <p role="status">
                          Card unlocked on this device.{' '}
                          <button className={s.light} onClick={() => changeQr('')}>
                            Clear card
                          </button>
                        </p>
                      ) : (
                        <label>
                          Or paste card JSON
                          <textarea
                            placeholder="Paste your private card here"
                            rows={2}
                            value={qr}
                            spellCheck={false}
                            autoComplete="off"
                            onChange={(e) => changeQr(e.target.value)}
                          />
                        </label>
                      )}
                      {isProtected(qr) && (
                        <Unlock
                          key={qr}
                          text={qr}
                          onOpen={(plain) => {
                            if (currentRevision === revision.current) changeQr(plain, true);
                          }}
                        />
                      )}
                      <button
                        disabled={!qr.trim() || isProtected(qr)}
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
      <Footer />
    </main>
  );
}
