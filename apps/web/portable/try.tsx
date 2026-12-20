import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Art, Shell, Split, History, ErrorNote, problem, type Receipt } from './shell';
import { wallet, inspect, type Claim } from './chain';
import { makePair, proveCard } from './proof';

import {
  ProtectionSetup,
  Delivery,
  Unlock,
  plainSettings,
  protectCards,
  type ProtectedCard,
} from '../src/components/Protection';

type Mode = 'choose' | 'live' | 'practice';
type Wallet = ReturnType<typeof wallet>;
const names = ['Alex', 'Sam'];
type Participant = { wallet: Wallet; card: string; proof?: Claim };
type Vault = { id: string; people: Participant[]; protectedCards?: ProtectedCard[] };
const short = (s: string) => s.slice(0, 8) + '…' + s.slice(-6);
function Demo() {
  const [mode, setMode] = useState<Mode>('choose');
  const [first, split] = useState(60);
  const [busy, status] = useState('');
  const [error, fail] = useState('');
  const [paid, pay] = useState([false, false]);
  const [selected, select] = useState<number | null>(null);
  const [checked, check] = useState<number | null>(null);
  const [pending, queue] = useState<number | null>(null);
  const [spent, blocked] = useState<number | null>(null);
  const [history, record] = useState<Receipt[]>([]);
  const [live, setLive] = useState<Vault>();
  const [settings, setSettings] = useState(plainSettings);
  const setup = useRef<{
    owner: Wallet;
    heirs: Wallet[];
    plan?: { root: string; vault: Vault };
  } | null>(null);
  const selectionId = useRef(0);
  const lock = useRef(false);
  const add = (label: string, hash: string) =>
    record((items) => (items.some((r) => r.hash === hash) ? items : [...items, { label, hash }]));
  const amounts = [first / 10, (100 - first) / 10];
  const balance = amounts.reduce((sum, v, i) => (paid[i] ? sum : sum + v), 0);
  const done = paid.every(Boolean);
  const ready = mode === 'practice' || !!live;
  const step = !ready ? 0 : done ? 3 : selected === null ? 1 : 2;
  const amount = selected !== null ? amounts[selected] : 0;
  const name = selected !== null ? names[selected] : '';
  const simulation = mode === 'practice';
  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    fail('');
    try {
      await work();
    } catch (e) {
      fail(problem(e));
    } finally {
      status('');
      lock.current = false;
    }
  }
  function startPractice() {
    setup.current = null;
    setMode('practice');
    fail('');
    select(null);
    check(null);
    blocked(null);
    pay([false, false]);
    setLive(undefined);
  }
  async function start() {
    setMode('live');
    status('Funding three disposable accounts…');
    const session = (setup.current ??= { owner: wallet(), heirs: [wallet(), wallet()] });
    const { owner, heirs } = session;
    await Promise.all([owner, ...heirs].map((w) => w.fund()));
    status('Creating a vault with a 10-second wait…');
    const { vault, hash } = await owner.create(10);
    add('Vault created', hash);
    status('Depositing 10 test XLM…');
    add('10 XLM deposited', await owner.deposit(vault));
    status('Making two private cards in this browser…');
    if (!session.plan) {
      const cards = await makePair(vault, first * 100);
      const protectedCards = settings.enabled
        ? await protectCards(cards, settings.twoPart)
        : undefined;
      session.plan = {
        root: JSON.parse(cards[0]).r,
        vault: {
          id: vault,
          protectedCards,
          people: heirs.map((wallet, i) => ({
            wallet,
            card: protectedCards ? protectedCards[i].text : cards[i],
          })),
        },
      };
    }
    status('Sealing the split on Stellar…');
    add('Split sealed', await owner.seal(vault, session.plan.root));
    setup.current = null;
    setLive(session.plan.vault);
  }
  const activeId = selectionId.current;
  async function review(i: number, unlocked?: string) {
    blocked(null);
    select(i);
    check(null);
    if (live) {
      const p = live.people[i];
      if (live.protectedCards && !unlocked) return;
      status('Proving this share on your device…');
      p.proof = await proveCard(unlocked ?? p.card, p.wallet.address);
      for (let pass = 0; pass < 9; pass++) {
        status('Checking the sealed plan and payout…');
        const quote = await inspect(p.proof, p.wallet.address);
        if (quote.spent) {
          delete p.proof;
          blocked(i);
          select(null);
          return;
        }
        if (quote.amount !== String(amounts[i]))
          throw Error('The amount changed. Stop and inspect the ledger before claiming.');
        if (!quote.remaining) {
          check(i);
          return;
        }
        status('Vault opens in about ' + quote.remaining + 's. Waiting for Stellar…');
        await new Promise((r) => setTimeout(r, Math.min(quote.remaining + 1, 11) * 1000));
      }
      throw Error('The timer is still running. Check this card again.');
    }
    if (paid[i]) {
      blocked(i);
      select(null);
      return;
    }
    check(i);
  }
  async function collect(i: number) {
    if ((i !== checked && i !== pending) || paid[i]) return;
    if (live) {
      status('Waiting for Stellar to confirm the payment…');
      const p = live.people[i];
      if (!p.proof) throw Error('Check the card again.');
      check(null);
      let result;
      try {
        result = await p.wallet.claim(p.proof, p.wallet.address, String(amounts[i]));
        queue(null);
      } catch (e) {
        if (problem(e).startsWith('Confirmation pending')) queue(i);
        else queue(null);
        throw e;
      }
      delete p.proof;
      add(names[i] + ' received ' + result.amount + ' XLM', result.hash);
    }
    pay((prev) => prev.map((v, index) => index === i || v));
    select(null);
    check(null);
    blocked(null);
  }
  const headline = done ? (
    <>
      Every share
      <br />
      <em>delivered.</em>
    </>
  ) : selected !== null ? (
    <>
      {name}’s
      <br />
      <em>envelope.</em>
    </>
  ) : ready ? (
    <>
      {paid.some(Boolean) ? 'One left.' : 'Pick a card.'}
      <br />
      <em>Your turn.</em>
    </>
  ) : (
    <>
      Two envelopes.
      <br />
      <em>One vault.</em>
    </>
  );
  const copy = done
    ? 'Both heirs collected their share. Try using a card again and see what happens.'
    : selected !== null
      ? 'The card proves one share. The signature ties it to this recipient. The payout and address become public when paid.'
      : ready
        ? live?.protectedCards
          ? 'Give each person their private card and share the unlock details separately. Switch roles to try opening an envelope.'
          : 'Switch roles. Each heir can collect their own share without the owner’s recovery phrase. Anyone with a copy can use the card.'
        : 'Imagine leaving your children two envelopes. Could they each collect their share without calling you? Try both sides of the handoff.';
  return (
    <Shell
      mode={
        simulation ? 'Offline simulation' : mode === 'live' ? 'Live Testnet' : 'Family rehearsal'
      }
      reset={() => location.reload()}
      locked={!!busy}
    >
      <ol className="steps">
        {['Set the split', 'Open a card', 'Collect', 'Receipt'].map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? 'step' : undefined}
            className={i <= step ? 'active' : ''}
          >
            {i < step ? '✓' : i + 1} <span>{s}</span>
          </li>
        ))}
      </ol>
      <div className="stage">
        <section className="story" key={step}>
          <h1>{headline}</h1>
          <p>{copy}</p>
          <div className="scene">
            <Art name={done ? 'coins' : selected !== null ? 'mail' : ready ? 'safe' : 'Courier'} />
            <span className="scribble">
              {done
                ? 'Love, Mom ♡'
                : selected !== null
                  ? 'For you, only.'
                  : ready
                    ? 'Open me!'
                    : 'For when you need it.'}
            </span>
          </div>
        </section>
        <div className="paper">
          <div className="cardhead">
            <span>
              {simulation
                ? 'SIMULATION · NO NETWORK'
                : mode === 'live'
                  ? 'STELLAR · TESTNET'
                  : 'FROM MOM’S DRAWER'}
            </span>
            <span>✦</span>
          </div>
          {!ready ? (
            <>
              <h2>How would you split it?</h2>
              <p className="fund">
                10 <span>test XLM</span>
              </p>
              <Split first={first} paid={paid} />
              <div className="pair">
                <b>Alex · {first}%</b>
                <b>Sam · {100 - first}%</b>
              </div>
              <input
                type="range"
                min="10"
                max="90"
                step="5"
                value={first}
                disabled={mode === 'live'}
                aria-label="Alex’s percentage"
                onChange={(e) => split(Number(e.target.value))}
              />
              {mode === 'choose' && (
                <>
                  <button className="primary" onClick={startPractice}>
                    Try the 90-second simulation →
                  </button>
                  <ProtectionSetup value={settings} onChange={setSettings} portable />
                  <button className="secondary" onClick={() => run(start)}>
                    Run on Stellar Testnet ↗
                  </button>
                  <p className="fine">
                    Live mode creates three temporary wallets and sends public test transactions.
                    Allow a few minutes. Keep this tab open.
                  </p>
                </>
              )}
            </>
          ) : (
            <>
              <h2>
                {done
                  ? 'Vault settled'
                  : selected === null
                    ? 'Whose turn is it?'
                    : 'Check the destination'}
              </h2>
              <p className="fund">
                {selected !== null ? amount : balance}{' '}
                <span>{selected !== null ? 'XLM for ' + name : 'XLM left'}</span>
              </p>
              <Split first={first} paid={paid} />
              {selected === null ? (
                <>
                  {live?.protectedCards && (
                    <Delivery bundle={{ cards: live.protectedCards, backup: '' }} labels={names} />
                  )}
                  {names.map((n, i) => (
                    <div className="choice" key={n}>
                      <button onClick={() => run(() => review(i))} disabled={!!busy}>
                        <span>
                          {paid[i] ? '✓ ' : ''}
                          {n} · {amounts[i]} XLM
                        </span>
                        <span>{paid[i] ? 'Try again' : 'Open'} →</span>
                      </button>
                      {live && !paid[i] && (
                        <a
                          className="save"
                          download={'AEON-' + n + '.json'}
                          href={
                            'data:application/json;charset=utf-8,' +
                            encodeURIComponent(live.people[i].card)
                          }
                        >
                          Save {n}’s private card ↓
                        </a>
                      )}
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <p className="destination">
                    {name}’s {simulation ? 'simulated' : 'temporary'} account
                  </p>
                  {live && <code className="address">{live.people[selected].wallet.address}</code>}
                  {pending === selected ? (
                    <button
                      className="primary"
                      disabled={!!busy}
                      onClick={() => run(() => collect(selected))}
                    >
                      Check payment status
                    </button>
                  ) : checked === selected ? (
                    <button
                      className="primary"
                      onClick={() => run(() => collect(selected))}
                      disabled={!!busy}
                    >
                      {simulation ? 'Simulate' : 'Claim'} {amount} XLM →
                    </button>
                  ) : live?.protectedCards ? (
                    !busy && (
                      <Unlock
                        key={selected}
                        text={live.people[selected].card}
                        onOpen={(plain) => {
                          if (selectionId.current === activeId)
                            return run(() => review(selected, plain));
                        }}
                      />
                    )
                  ) : (
                    !busy && (
                      <button className="primary" onClick={() => run(() => review(selected))}>
                        Check again
                      </button>
                    )
                  )}
                  <button
                    className="link"
                    disabled={!!busy || pending !== null}
                    onClick={() => {
                      selectionId.current++;
                      if (live) delete live.people[selected].proof;
                      select(null);
                      check(null);
                      fail('');
                    }}
                  >
                    ← Back to envelopes
                  </button>
                </>
              )}
              {spent !== null && (
                <p role="status" className="notice">
                  Already claimed. {names[spent]}’s card cannot pay twice.
                </p>
              )}
              {done && (
                <p className="success" role="status">
                  ✓ {simulation ? 'Simulated split complete' : 'Both payments confirmed'} · 10 XLM
                  total
                </p>
              )}
              {live && (
                <details>
                  <summary>Vault {short(live.id)}</summary>
                  <code className="address">{live.id}</code>
                  <p className="fine">
                    {live.protectedCards
                      ? 'Save the encrypted card and keep the unlock details separate.'
                      : 'Only save a test card if you plan to try independent recovery. A copy can collect it.'}
                  </p>
                </details>
              )}
              {simulation && (
                <p className="fine">
                  Practice only. This skips the timer and sends no transactions.
                </p>
              )}
            </>
          )}
          {busy && (
            <p className="working" role="status">
              {busy}
            </p>
          )}
          <ErrorNote error={error} />
          {error && !busy && mode === 'live' && !ready && (
            <>
              <button className="primary" onClick={() => run(start)}>
                Resume live setup
              </button>
              <button className="secondary" onClick={startPractice}>
                Leave live setup for simulation
              </button>
              <p className="fine">
                Leaving discards this session. Any recorded Testnet receipts remain below.
              </p>
            </>
          )}
        </div>
      </div>
      <section className="challenge">
        <Art name="mail" />
        <div>
          <h2>What if AEON disappears?</h2>
          <p>
            Run the live example. Save one unclaimed private card and this recovery file, then close
            the demo. Open the recovery file in a fresh browser. You’ll need Stellar Testnet and
            Friendbot to settle.
          </p>
          <a download="AEON-recover.html" href="./recover.html">
            Save the recovery kit ↓
          </a>
        </div>
      </section>
      <History items={history} />
    </Shell>
  );
}
createRoot(document.getElementById('app')!).render(<Demo />);
