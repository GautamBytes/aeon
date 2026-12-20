'use client';
import { useState, useRef, useEffect } from 'react';
import {
  openBackup,
  unlockCard,
  needsKeyFile,
  plainSettings,
  type Bundle,
  type Settings,
} from '@aeon/sdk/protection';
export {
  plainSettings,
  protectPlan,
  protectCards,
  isProtected,
  isBackup,
  needsKeyFile,
  checkSettings,
  type Settings,
  type ProtectedCard,
  type Bundle,
} from '@aeon/sdk/protection';

const style = `
.aeon-lock{background:#eee9ff;color:#211937;border:2px solid #211937;border-radius:15px;margin:18px 0;padding:15px;text-align:left;overflow-wrap:anywhere;font:500 15px/1.42 DM,system-ui,sans-serif}
.aeon-lock.locked{background:#c6f5dc}
.aeon-lock strong,.aeon-lock summary{font-weight:800;cursor:pointer}
.aeon-lock p,.aeon-lock label,.aeon-lock div{margin:8px 0;font-size:14px}
.aeon-lock p:last-child{margin-bottom:0}
.aeon-lock.aeon-lock label{display:block;font-weight:700}
.aeon-lock.aeon-lock label.switch{display:flex;gap:10px;align-items:center;margin:0;cursor:pointer;font-size:16px}
.aeon-lock.aeon-lock input[type=checkbox]{width:20px;height:20px;min-width:20px;margin:0;padding:0;accent-color:#5135c9}
.aeon-lock.aeon-lock input:not([type=checkbox]){display:block;font-size:16px;width:100%;max-width:100%;box-sizing:border-box;border:1.5px solid #211937;border-radius:9px;background:#fffdf3;padding:10px;margin-top:5px}
.aeon-lock.aeon-lock button{font:700 14px/1.25 DM,system-ui,sans-serif;padding:9px 12px;margin:5px 6px 5px 0;color:#211937;border:2px solid #211937;border-radius:10px;box-shadow:2px 3px 0 #211937;background:#ffde52;cursor:pointer}
.aeon-lock.aeon-lock button:hover:enabled{background:#ffbadc;color:#211937}
.aeon-lock.aeon-lock button:disabled{opacity:.65;cursor:default}
.aeon-lock code{display:block;user-select:all;background:#fff;border-radius:8px;padding:10px;word-break:break-all;color:#211937;font-size:15px}
.aeon-lock details{margin-top:14px;color:#211937;border-top:1px dashed #5e5377;padding-top:10px}
.aeon-lock [role=alert]{color:#801b31;font-weight:750}
@media print{.aeon-lock{display:none!important}}
`;
export function ProtectionSetup({
  value,
  onChange,
  portable = false,
  disabled = false,
}: {
  value: Settings;
  onChange: (v: Settings) => void;
  portable?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className={'aeon-lock' + (value.enabled ? ' locked' : '')}>
      <style>{style}</style>
      <label className="switch">
        <input
          type="checkbox"
          checked={value.enabled}
          disabled={disabled}
          onChange={(e) => onChange({ ...plainSettings, enabled: e.target.checked })}
        />
        Protect these cards
      </label>
      {!value.enabled ? (
        <p>Plain mode. Anyone with a card copy can claim its share.</p>
      ) : (
        <>
          <p>
            Each person gets a different unlock code. Give it to them separately from their card.
          </p>
          <label className="switch">
            <input
              type="checkbox"
              checked={value.twoPart}
              disabled={disabled}
              onChange={(e) => onChange({ ...value, twoPart: e.target.checked })}
            />
            Also require a separate key file
          </label>
          {value.twoPart && (
            <p>
              Each heir needs their own key file as well as the code. Store the file on a different
              device.
            </p>
          )}
          {!portable && (
            <>
              <label>
                Owner backup passphrase
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={256}
                  disabled={disabled}
                  value={value.passphrase}
                  onChange={(e) => onChange({ ...value, passphrase: e.target.value })}
                />
              </label>
              <label>
                Confirm backup passphrase
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={256}
                  disabled={disabled}
                  value={value.confirm}
                  onChange={(e) => onChange({ ...value, confirm: e.target.value })}
                />
              </label>
              <p>
                Use at least 16 characters. A unique phrase of random words is best. This backup
                holds every underlying card. Keep the passphrase separate. There is no reset.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
async function readLimited(file: File | undefined, max: number) {
  if (!file || file.size > max) throw Error('Choose the correct AEON file.');
  return file.text();
}
export function Unlock({
  text,
  onOpen,
  disabled = false,
}: {
  text: string;
  onOpen: (plain: string) => void | Promise<void>;
  disabled?: boolean;
}) {
  const [code, setCode] = useState(''),
    [key, setKey] = useState<File>(),
    [error, fail] = useState(''),
    [working, wait] = useState(false);
  const two = needsKeyFile(text);
  const active = useRef(false);
  async function unlock() {
    if (active.current) return;
    active.current = true;
    wait(true);
    fail('');
    try {
      const plain = await unlockCard(text, code, two ? await readLimited(key, 512) : undefined);
      setCode('');
      setKey(undefined);
      await onOpen(plain);
    } catch {
      fail(
        'Could not unlock this card. Check the code' +
          (two ? ' and its matching key file' : '') +
          '.',
      );
    } finally {
      active.current = false;
      wait(false);
    }
  }
  return (
    <div className="aeon-lock">
      <style>{style}</style>
      <strong>Protected card</strong>
      <label>
        Unlock code
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={80}
          disabled={disabled || working}
          value={code}
          onChange={(e) => {
            fail('');
            setCode(e.target.value);
          }}
        />
      </label>
      {two && (
        <label>
          Matching key file
          <input
            type="file"
            disabled={disabled || working}
            accept=".json"
            onChange={(e) => {
              setKey(e.target.files?.[0]);
              fail('');
            }}
          />
        </label>
      )}
      <button
        type="button"
        disabled={disabled || working || !code.trim() || (two && !key)}
        onClick={unlock}
      >
        {working ? 'Opening…' : 'Unlock card'}
      </button>
      <p>Opens on this device. No code or key file is sent to AEON.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function saveKey(text: string, index: number) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.href = url;
  link.download = 'aeon-unlock-key-' + (index + 1) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function RestoreBackup({
  text,
  onOpen,
  disabled = false,
}: {
  text: string;
  onOpen: (original: string[], bundle: Bundle) => void | Promise<void>;
  disabled?: boolean;
}) {
  const [secret, setSecret] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  async function restore() {
    wait(true);
    fail('');
    try {
      const { original, bundle } = await openBackup(text, secret);
      setSecret('');
      await onOpen(original, bundle);
    } catch {
      fail('Could not restore this backup. Check the file, vault and passphrase.');
    } finally {
      wait(false);
    }
  }
  return (
    <div className="aeon-lock">
      <style>{style}</style>
      <strong>Encrypted owner backup</strong>
      <label>
        Backup passphrase
        <input
          value={secret}
          type="password"
          autoComplete="off"
          disabled={busy || disabled}
          maxLength={256}
          onChange={(e) => {
            setSecret(e.target.value);
            fail('');
          }}
        />
      </label>
      <button type="button" disabled={busy || disabled || !secret} onClick={restore}>
        {busy ? 'Opening…' : 'Open backup'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function Delivery({ bundle, labels }: { bundle?: Bundle; labels: string[] }) {
  const [visible, show] = useState<number | null>(null),
    [file, setFile] = useState(''),
    [failed, fail] = useState(false),
    [checked, check] = useState('');
  useEffect(() => {
    if (visible === null) return;
    const hide = () => show(null);
    const timeout = window.setTimeout(hide, 60000);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [visible]);
  if (!bundle) return null;
  const recovered = bundle.cards.every((c) => !c.code);
  const two = bundle.cards.some((c) => needsKeyFile(c.text));
  return (
    <div className="aeon-lock locked">
      <style>{style}</style>
      <strong>{recovered ? 'Protected cards restored' : 'Keep these apart'}</strong>
      {recovered ? (
        <p>
          Original unlock codes and key files are not in this backup. Reprint the locked cards or
          replace the plan before any payout if credentials are missing.
        </p>
      ) : (
        <>
          <p>
            Save each code{two ? ' and key file' : ''} now, separately from its card. They disappear
            when this page closes.{' '}
            {bundle.backup
              ? 'The owner backup does not save unlock codes.'
              : 'This quick demo has no owner backup.'}
          </p>
          {bundle.cards.map((item, i) => (
            <div key={i}>
              <b>{labels[i] || 'Card ' + (i + 1)}</b>
              <br />
              <button type="button" onClick={() => show(visible === i ? null : i)}>
                {visible === i ? 'Hide' : 'Show'} code {i + 1}
              </button>
              {item.keyFile && (
                <button type="button" onClick={() => saveKey(item.keyFile!, i)}>
                  Save key {i + 1}
                </button>
              )}
              {visible === i && <code aria-label={'Unlock code ' + (i + 1)}>{item.code}</code>}
            </div>
          ))}
        </>
      )}
      {bundle.backup && (
        <details>
          <summary>Rehearse backup recovery</summary>
          <p>
            Load the saved encrypted backup and re-enter your passphrase. This does not sign or
            replace a plan.
          </p>
          <label>
            Check saved backup
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                setFile('');
                fail(false);
                check('');
                try {
                  const contents = await readLimited(f, 262144);
                  if (contents !== bundle.backup) throw Error();
                  setFile(contents);
                } catch {
                  fail(true);
                }
              }}
            />
          </label>
          {failed && <p role="alert">Choose the encrypted backup for this exact plan.</p>}
          {file && file === bundle.backup && (
            <RestoreBackup
              text={file}
              onOpen={(original, result) => {
                if (
                  original.length !== bundle.cards.length ||
                  result.cards.some((c, i) => c.text !== bundle.cards[i].text)
                )
                  throw Error();
                check(file);
                setFile('');
              }}
            />
          )}
          {checked === bundle.backup && (
            <p role="status">
              Backup rehearsal passed. All {bundle.cards.length} cards match this plan.
            </p>
          )}
        </details>
      )}
    </div>
  );
}
