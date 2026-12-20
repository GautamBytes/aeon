import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { StrKey } from '@stellar/stellar-sdk/base';
import { Buffer } from 'buffer';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { Unlock, isProtected } from '../src/components/Protection';
import { readCard } from '../src/lib/cards';
import { proveCard } from './proof';
import { wallet, inspect, type Claim } from './chain';
import { Art, Shell, History, ErrorNote, problem } from './shell';

type Quote = Awaited<ReturnType<typeof inspect>>;
const { __AEON_QR__ } = globalThis as typeof globalThis & { __AEON_QR__: string };
prepareZXingModule({
  overrides: { wasmBinary: Uint8Array.from(Buffer.from(__AEON_QR__, 'base64')).buffer },
});
async function load(file: File) {
  if (/\.json$/i.test(file.name)) {
    if (file.size > 16384) throw Error('Choose one private JSON card, not the owner backup.');
    return file.text();
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 25000000)
    throw Error('Choose one JSON card or a PNG, JPEG or WebP photo under 25 MB.');
  const scan = (input: File | ImageData) =>
    readBarcodes(input, { formats: ['QRCode'], tryHarder: true });
  let codes = await scan(file);
  if (!codes.length) {
    const image = await createImageBitmap(file);
    try {
      for (const target of [1600, 1000]) {
        const ratio = target / Math.max(image.width, image.height);
        if (ratio >= 1) continue;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.width * ratio);
        canvas.height = Math.round(image.height * ratio);
        const ctx = canvas.getContext('2d');
        if (!ctx) break;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        codes = await scan(ctx.getImageData(0, 0, canvas.width, canvas.height));
        if (codes.length) break;
      }
    } finally {
      image.close();
    }
  }
  if (codes.length !== 1)
    throw Error('Use a clear photo of one card. You can also load the original JSON.');
  return codes[0].text;
}

function Recovery() {
  const [payer] = useState(wallet);
  const [lockedCard, setLockedCard] = useState('');
  const generation = useRef(0);
  const revision = generation.current;
  const [card, setCard] = useState('');
  const [custom, useCustom] = useState(false);
  const [address, setAddress] = useState('');
  const recipient = custom ? address.trim() : payer.address;
  const [proof, setProof] = useState<Claim>();
  const [quote, setQuote] = useState<Quote>();
  const [paid, setPaid] = useState<{ hash: string; amount: string }>();
  const [pending, setPending] = useState(false);
  const [busy, status] = useState('');
  const [error, fail] = useState('');
  const lock = useRef(false);
  const step = paid ? 3 : quote ? 2 : proof ? 1 : 0;
  async function run(label: string, work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    status(label);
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
  function reset() {
    generation.current++;
    if (lockedCard) setCard('');
    setProof(undefined);
    setQuote(undefined);
    fail('');
  }
  async function choose(file: File) {
    setCard('');
    reset();
    setLockedCard('');
    const text = await load(file);
    if (isProtected(text)) {
      setLockedCard(text);
      return;
    }
    readCard(text);
    setCard(text);
  }
  async function verify() {
    if (!StrKey.isValidEd25519PublicKey(recipient))
      throw Error('Enter a valid public G address. Never enter a wallet secret.');
    try {
      setProof(await proveCard(card, recipient));
      if (lockedCard) setCard('');
    } catch {
      throw Error(
        'Local check failed. Use an unmodified individual AEON card in a current browser.',
      );
    }
  }
  async function refresh() {
    if (!proof) return;
    if (!custom) await payer.fund();
    const current = await inspect(proof, recipient);
    setQuote(current);
  }
  async function collect() {
    if (!proof || !quote || quote.spent || quote.remaining > 0 || paid) return;
    try {
      await payer.fund();
      const result = await payer.claim(proof, recipient, quote.amount);
      setLockedCard('');
      setPaid(result);
      setPending(false);
      setCard('');
      setProof(undefined);
    } catch (e) {
      if (problem(e).startsWith('Confirmation pending')) setPending(true);
      else {
        setPending(false);
        setQuote(undefined);
      }
      throw e;
    }
  }
  const summary =
    paid &&
    JSON.stringify(
      { network: 'Stellar Testnet', recipient, amountXLM: paid.amount, transaction: paid.hash },
      null,
      2,
    );
  return (
    <Shell mode="Recovery kit" locked={!!busy || pending} reset={() => location.reload()}>
      <ol className="steps">
        {['Read card', 'Verify', 'Review', 'Receipt'].map((s, i) => (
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
          <h1>
            {paid ? (
              <>
                It arrived.
                <br />
                <em>All yours.</em>
              </>
            ) : quote?.spent ? (
              <>
                Already
                <br />
                <em>collected.</em>
              </>
            ) : proof ? (
              <>
                Your share.
                <br />
                <em>Your call.</em>
              </>
            ) : (
              <>
                No website?
                <br />
                <em>Open here.</em>
              </>
            )}
          </h1>
          <p>
            {paid
              ? 'Save the public receipt. You can check it on Stellar even after closing this file.'
              : proof
                ? 'The proof is built here on your device. Stellar checks the sealed plan, the clock and whether this share has already been paid.'
                : 'Use one private card to recover your share. You can check it offline, then connect directly to Stellar Testnet when you’re ready.'}
          </p>
          <div className="scene">
            <Art name={paid ? 'coins' : proof ? 'shield' : 'mail'} />
            <span className="scribble">{paid ? 'Keep this receipt ♡' : 'You’ve got this.'}</span>
          </div>
        </section>
        <div className="paper">
          <div className="cardhead">
            <span>
              {paid
                ? 'Confirmed · Stellar Testnet'
                : quote
                  ? 'Stellar Testnet'
                  : proof
                    ? 'Proof checked locally'
                    : 'Private · on this device'}
            </span>
            <span>✦</span>
          </div>
          {paid ? (
            <>
              <h2>Payment confirmed</h2>
              <p className="fund">
                {paid.amount} <span>test XLM</span>
              </p>
              <p>Paid to {custom ? 'your address' : 'a disposable account'}</p>
              <code className="address">{recipient}</code>
              <a
                className="primary download"
                download="AEON-receipt.json"
                href={'data:application/json;charset=utf-8,' + encodeURIComponent(summary || '')}
              >
                Save public receipt ↓
              </a>
              <p className="fine">
                {custom
                  ? 'No wallet secret was needed.'
                  : 'Keys for this temporary account disappear when you close the file.'}
              </p>
              <History items={[{ label: 'View payment', hash: paid.hash }]} />
            </>
          ) : !proof ? (
            <>
              <h2>Find your envelope</h2>
              <label className="drop">
                {card || lockedCard
                  ? '✓ Card loaded · Choose another'
                  : 'Choose a JSON card or QR photo'}
                <input
                  type="file"
                  aria-label="Private card"
                  accept=".json,image/png,image/jpeg,image/webp"
                  disabled={!!busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void run('Reading on this device…', () => choose(file));
                  }}
                />
              </label>
              <fieldset disabled={!!busy}>
                <legend>Where should the share go?</legend>
                <label>
                  <input
                    type="radio"
                    checked={!custom}
                    onChange={() => {
                      reset();
                      useCustom(false);
                    }}
                  />{' '}
                  A disposable Testnet account
                </label>
                <label>
                  <input
                    type="radio"
                    checked={custom}
                    onChange={() => {
                      reset();
                      useCustom(true);
                    }}
                  />{' '}
                  My active Testnet address
                </label>
                {custom && (
                  <input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Recipient G address"
                    placeholder="Public G address only"
                    value={address}
                    onChange={(e) => {
                      reset();
                      setAddress(e.target.value);
                    }}
                  />
                )}
              </fieldset>
              {lockedCard && !card && (
                <Unlock
                  key={revision}
                  text={lockedCard}
                  disabled={!!busy}
                  onOpen={(plain) => {
                    if (generation.current !== revision) return;
                    readCard(plain);
                    setCard(plain);
                    fail('');
                  }}
                />
              )}
              {lockedCard && card && (
                <button className="link" disabled={!!busy} onClick={reset}>
                  Lock card again
                </button>
              )}
              <button
                className="primary"
                disabled={!!busy || !card}
                onClick={() => run('Checking the card offline…', verify)}
              >
                Verify offline →
              </button>
              <p className="fine">
                {lockedCard
                  ? 'Keep your unlock details apart from the encrypted card.'
                  : 'No wallet phrase needed. Keep the card private. Anyone with a plain copy can attempt to collect it.'}
              </p>
            </>
          ) : (
            <>
              <h2>
                {quote?.spent
                  ? 'This card is spent'
                  : quote
                    ? quote.remaining
                      ? 'The vault is waiting'
                      : 'Ready to claim'
                    : 'Card proof verified'}
              </h2>
              <p className="fund">
                {quote && !quote.spent ? quote.amount : proof.shareBps / 100}{' '}
                <span>{quote && !quote.spent ? 'test XLM' : '% share'}</span>
              </p>
              <p className="destination">
                {custom ? 'Your Testnet address' : 'Temporary recipient'}
              </p>
              <code className="address">{recipient}</code>
              <details>
                <summary>Check the vault ID</summary>
                <code className="address">{proof.vault}</code>
              </details>
              {!quote ? (
                <>
                  <p className="fine">
                    This checks the card against its own commitment. Connect to check the actual
                    vault. Stellar sees the address, share and signed proof during simulation. Your
                    card seed stays here.
                    {!custom ? ' Friendbot will fund a temporary account.' : ''}
                  </p>
                  <button
                    className="primary"
                    disabled={!!busy}
                    onClick={() => run('Checking Stellar Testnet…', refresh)}
                  >
                    Check on Stellar →
                  </button>
                </>
              ) : quote.spent ? (
                <p className="notice" role="status">
                  Already claimed. No further payment can be made with this card.
                </p>
              ) : quote.remaining ? (
                <>
                  <p className="fine">
                    About {quote.remaining} seconds left at the last check. The owner can restart
                    the timer before the first payment.
                  </p>
                  <button
                    className="secondary"
                    disabled={!!busy}
                    onClick={() => run('Checking the timer…', refresh)}
                  >
                    Refresh timer
                  </button>
                </>
              ) : (
                <>
                  <p className="fine">
                    The simulation passed. Claiming sends a public transaction.{' '}
                    {custom
                      ? 'A disposable account pays the test fees.'
                      : 'Temporary keys disappear when this file closes.'}
                  </p>
                  <button
                    className="primary"
                    disabled={!!busy}
                    onClick={() => run('Confirming on Stellar…', collect)}
                  >
                    {pending ? 'Check payment status' : 'Claim ' + quote.amount + ' XLM →'}
                  </button>
                </>
              )}
              {!pending && (
                <button className="link" disabled={!!busy} onClick={reset}>
                  ← Change card or destination
                </button>
              )}
            </>
          )}
          {busy && (
            <p className="working" role="status">
              {busy}
            </p>
          )}
          <ErrorNote error={error} />
        </div>
      </div>
    </Shell>
  );
}
createRoot(document.getElementById('app')!).render(<Recovery />);
