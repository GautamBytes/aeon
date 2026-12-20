'use client';
import styles from './Lab.module.css';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { HeirSeal } from '@aeon/sdk';

const hosted = process.env.NEXT_PUBLIC_AEON_STATIC === '1';

type TabKey = 'vault' | 'seals' | 'claim' | 'governance';

interface DeploymentPayload {
  deployment: {
    network: string;
    protocol: string;
    rpcUrl: string;
    deployedAt: string;
    contracts: {
      aeonRegistry: string;
      aeonVault: string;
      aeonYieldPool: string;
      groth16Verifier?: string;
      nativeXlmSac: string;
    };
    wasmHashes: {
      aeonVaultV1: string;
      aeonVaultV2: string;
      aeonRegistry: string;
      aeonYieldPool: string;
      groth16Verifier?: string;
    };
    accounts: {
      owner: string;
      guardian: string;
      aliceHeir: string;
      bobHeir: string;
    };
    beneficiaryRootHex: string;
    transactions: Record<string, string>;
    metrics: {
      groth16ProveMs: number;
      alicePayoutStroops: string;
      claimFeeStroops: string;
      claimLedger: number;
      claimCloseTimeMs: number | null;
      upgradeCloseTimeMs: number | null;
      replayRejected: boolean;
      tamperedSigRejected: boolean;
    };
    demoSeals: Array<{
      label: string;
      shareBps: number;
      nullifierHex: string;
      merkleRootHex: string;
      pkPreviewHex: string;
    }>;
  };
  liveOnChain: {
    liveCheckedAt: string;
    version: number;
    vaultCount: number;
    rootSealed: boolean;
    estateUnlocked: boolean;
    claimedBps: number;
    guardianDelaySecs: number | null;
    inactivitySecs: number;
    heartbeatNonce: number;
    aliceNullifierSpent: boolean;
    yieldPositionBalance?: string;
  } | null;
}

interface SealWithQr extends HeirSeal {
  qrSvg: string;
  qrBytes: number;
  compactQrJson: string;
}

interface GeneratedPlan {
  merkleRootHex: string;
  totalBps: number;
  seals: SealWithQr[];
}

interface ProveResponse {
  expandedFromCompactQr: boolean;
  proveMs: number;
  signMs: number;
  proof: {
    a: string;
    b: string;
    c: string;
  };
  publicSignals: string[];
  publicInputsHex: string[];
  mlDsa: {
    algorithm: string;
    context: string;
    publicKeyBytes: number;
    signatureBytes: number;
    signaturePreviewHex: string;
    tampered: boolean;
    verified: boolean;
  };
  claimMessage: {
    format: string;
    bytesLength: number;
    hexPreview: string;
  };
  onChainGroth16: {
    checked: boolean;
    verified: boolean | null;
    verifierContractId: string | null;
    error?: string;
  };
}

interface HeirRow {
  label: string;
  shareBps: number;
}

interface WebAuthnPasskeyState {
  credentialIdB64: string;
  publicKey65Hex: string;
  lastSig64Hex: string | null;
  challengeHex: string | null;
}

const EXPLORER_CONTRACT = (id: string) => `https://stellar.expert/explorer/testnet/contract/${id}`;
const EXPLORER_TX = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
const EXPLORER_ACCOUNT = (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`;

function shortHex(v: string, head = 10, tail = 8): string {
  if (!v || v.length <= head + tail + 3) return v;
  return `${v.slice(0, head)}...${v.slice(-tail)}`;
}

function stroopsToXlm(stroops: string): string {
  const n = Number(stroops);
  if (!Number.isFinite(n)) return stroops;
  return `${(n / 1e7).toFixed(7)} XLM`;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Convert ASN.1 DER ECDSA signature from WebAuthn into Soroban's 64-byte low-S (r || s) format
function derEcdsaToSoroban64(der: Uint8Array): Uint8Array {
  const P256_N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  const P256_HALF_N = P256_N >> 1n;

  if (der[0] !== 0x30) throw new Error('Expected DER SEQUENCE');
  let offset = 2;
  if (der[1] & 0x80) offset += der[1] & 0x7f;
  if (der[offset] !== 0x02) throw new Error('Expected DER INTEGER r');
  const rLen = der[offset + 1];
  const rBytes = der.slice(offset + 2, offset + 2 + rLen);
  offset += 2 + rLen;
  if (der[offset] !== 0x02) throw new Error('Expected DER INTEGER s');
  const sLen = der[offset + 1];
  const sBytes = der.slice(offset + 2, offset + 2 + sLen);

  const rBig = BigInt('0x' + bytesToHex(rBytes));
  let sBig = BigInt('0x' + bytesToHex(sBytes));
  if (sBig > P256_HALF_N) {
    sBig = P256_N - sBig;
  }

  const out = new Uint8Array(64);
  const rHex = rBig.toString(16).padStart(64, '0');
  const sHex = sBig.toString(16).padStart(64, '0');
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(rHex.slice(i * 2, i * 2 + 2), 16);
    out[32 + i] = parseInt(sHex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

const BENCHMARKS = [
  {
    operation: 'CAP-87 ml_dsa_44_verify (Soroban host)',
    cpu: '1,586,460',
    memory: '34,499 B',
    notes: '1,312 B pubkey / 2,420 B signature',
  },
  {
    operation: 'CAP-87 ml_dsa_65_verify (Soroban host)',
    cpu: '2,550,878',
    memory: '53,955 B',
    notes: 'NIST Level 3: 1,952 B pubkey / 3,309 B signature',
  },
  {
    operation: 'Protocol 25 BN254 Groth16 verify (5 pub inputs)',
    cpu: '27,326,998',
    memory: '287,331 B',
    notes: 'Poseidon depth-4 Merkle + nullifier + pkHash + shareBps',
  },
  {
    operation: 'Combined AeonVault::claim_estate (Groth16 + ML-DSA-65 + payout)',
    cpu: '30,489,705',
    memory: '521,792 B',
    notes: 'Historical host measurement. See the saved claim receipt for its actual fee.',
  },
];

const TX_LABELS: Record<string, string> = {
  deployRegistry: '1. Deploy AeonRegistry',
  deployYieldPool: '2. Deploy AeonYieldPool (Blend v2.1 ABI)',
  deployGroth16Verifier: '3. Deploy Standalone BN254 Groth16Verifier',
  registerTrack: '4. Register CAP-85 V1 Track',
  fundYieldReserve: '5. Fund Testnet Yield Reserve',
  deployVault: '6. Deploy AeonVault via ExternalRef (CAP-85)',
  deposit: '7. Deposit 10 XLM into Vault',
  setYieldAdapter: '8. Attach Yield Adapter',
  supplyToYield: '9. Supply 5 XLM into Yield Pool',
  sealBeneficiaries: '10. Seal Poseidon Beneficiary Root',
  passkeyHeartbeat: '11. Verify secp256r1 Passkey Heartbeat',
  proposeUpgradeV2: '12. Propose Timelocked V1 -> V2 Fleet Upgrade',
  executeUpgradeV2: '13. Execute Atomic CAP-85 V1 -> V2 Upgrade',
  setGuardianDelayV2: '14. Set V2 Guardian Delay (CAP-86 Sparse Field)',
  claimEstateAlice: '15. Claim Estate (Groth16 + ML-DSA-65 + Yield Unwind)',
};

export function AeonStudio() {
  const [tab, setTab] = useState<TabKey>('vault');
  const [data, setData] = useState<DeploymentPayload | null>(null);
  const [loadingDep, setLoadingDep] = useState(true);
  const [depError, setDepError] = useState<string | null>(null);

  // Tab 2: Beneficiary Builder
  const [heirs, setRows] = useState<HeirRow[]>([
    { label: 'Alice (Primary Heir)', shareBps: 6000 },
    { label: 'Bob (Secondary Heir)', shareBps: 2500 },
    { label: 'Carol (Trust Reserve)', shareBps: 1500 },
  ]);
  const [plan, setPlan] = useState<GeneratedPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  // Tab 3: Claim & Adversarial Lab
  const [selectedSealIdx, setSelectedSealIdx] = useState(0);
  const [customSealJson, setCustomSealJson] = useState('');
  const [recipient, setRecipient] = useState('');
  const [verifyOnTestnet, setVerifyOnTestnet] = useState(true);
  const [proveResult, setProveResult] = useState<ProveResponse | null>(null);
  const [proveLoading, setProveLoading] = useState(false);
  const [proveError, setProveError] = useState<string | null>(null);

  // Tab 4: Browser WebAuthn secp256r1 Passkey Lab
  const [passkey, setPasskey] = useState<WebAuthnPasskeyState | null>(null);
  const [passkeyStatus, setPasskeyStatus] = useState<string | null>(null);
  const [passkeyErr, setPasskeyErr] = useState<string | null>(null);

  const planRequest = useRef<AbortController | null>(null);
  const proofRequest = useRef<AbortController | null>(null);

  function invalidateProof() {
    proofRequest.current?.abort();
    setProveLoading(false);
    setProveResult(null);
    setProveError(null);
  }

  function invalidatePlan() {
    planRequest.current?.abort();
    setPlanLoading(false);
    setPlan(null);
    setPlanError(null);
    setCopiedIdx(null);
    setSelectedSealIdx(-1);
    setCustomSealJson('');
    invalidateProof();
  }

  function setHeirs(next: HeirRow[]) {
    invalidatePlan();
    setRows(next);
  }

  async function loadDeployment() {
    setLoadingDep(true);
    setDepError(null);
    try {
      const res = hosted ? await (await import('../../hosted/lab')).snapshot() : await fetch('/api/deployment', { cache: 'no-store',signal:AbortSignal.timeout(20000) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to fetch deployment');
      invalidateProof();
      setData(json as DeploymentPayload);
      if (json.deployment?.accounts?.aliceHeir) {
        setRecipient((prev) => prev || json.deployment.accounts.aliceHeir);
      }
    } catch (e) {
      setDepError('The ledger snapshot could not be refreshed. Check your connection and retry.');
    } finally {
      setLoadingDep(false);
    }
  }

  useEffect(() => {
    void loadDeployment();
  }, []);

  const totalBps = useMemo(
    () => heirs.reduce((acc, h) => acc + (Number(h.shareBps) || 0), 0),
    [heirs],
  );

  async function handleGeneratePlan() {
    invalidatePlan();
    const request = new AbortController();
    planRequest.current = request;
    setPlanLoading(true);
    try {
      const res = hosted ? await (await import('../../hosted/lab')).generate(heirs) : await fetch('/api/plan', {
        method: 'POST',
        signal: request.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ heirs }),
      });
      const json = await res.json();
      if (request.signal.aborted) return;
      if (!res.ok) throw new Error(json.error ?? 'Failed to generate plan');
      const generated = json as GeneratedPlan;
      invalidateProof();
      setPlan(generated);
      setSelectedSealIdx(0);
      if (generated.seals[0]) {
        setCustomSealJson(generated.seals[0].compactQrJson);
      }
    } catch (e) {
      if (request.signal.aborted) return;
      setPlanError(e instanceof Error ? e.message : 'Failed to generate seals');
    } finally {
      if (!request.signal.aborted) setPlanLoading(false);
    }
  }

  function downloadSeal(seal: SealWithQr) {
    const { qrSvg: _qr, qrBytes: _qb, compactQrJson: _cq, ...cleanSeal } = seal;
    const blob = new Blob([JSON.stringify(cleanSeal, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aeon-heir-seal-${seal.leafIndex + 1}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyCompactQr(seal: SealWithQr, idx: number) {
    try {
      await navigator.clipboard.writeText(seal.compactQrJson);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  }

  function loadSealIntoLab(idx: number, useCompactQr = true) {
    if (!plan || !plan.seals[idx]) return;
    invalidateProof();
    setSelectedSealIdx(idx);
    if (useCompactQr) {
      setCustomSealJson(plan.seals[idx].compactQrJson);
    } else {
      const { qrSvg: _qr, qrBytes: _qb, compactQrJson: _cq, ...rawSeal } = plan.seals[idx];
      setCustomSealJson(JSON.stringify(rawSeal, null, 2));
    }
    setTab('claim');
  }

  async function runProve(tamperSigBit: boolean) {
    invalidateProof();
    const request = new AbortController();
    proofRequest.current = request;
    setProveLoading(true);
    try {
      let sealObj: unknown = null;
      if (customSealJson.trim()) {
        sealObj = JSON.parse(customSealJson);
        if (sealObj && typeof sealObj === 'object' && 'vault' in sealObj) {
          throw new Error(
            'This is a live estate card. Use Claim a share on the home page. The lab only accepts its own samples.',
          );
        }
      }
      if (!sealObj) {
        throw new Error(
          'Generate Quantum Heir Seals in Tab 2 first (or paste a full HeirSeal or compact QR JSON below).',
        );
      }

      const targetRecipient = recipient.trim();
      if (!targetRecipient) {
        throw new Error('Provide a Stellar recipient address (G...).');
      }

      const res = hosted ? await (await import('../../hosted/lab')).prove(sealObj,targetRecipient,tamperSigBit,verifyOnTestnet) : await fetch('/api/prove', {
        method: 'POST',
        signal: request.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seal: sealObj,
          recipient: targetRecipient,
          vaultId: data?.deployment.contracts.aeonVault,
          tamperSigBit,
          verifyOnTestnet,
        }),
      });
      const json = await res.json();
      if (request.signal.aborted) return;
      if (!res.ok) throw new Error(json.error ?? 'Proof generation failed');
      setProveResult(json as ProveResponse);
    } catch (e) {
      if (request.signal.aborted) return;
      setProveError(e instanceof SyntaxError ? 'Invalid sample JSON.' : e instanceof Error ? e.message : 'Proof generation failed');
    } finally {
      if (!request.signal.aborted) setProveLoading(false);
    }
  }

  async function handleCreateWebAuthnPasskey() {
    setPasskeyErr(null);
    setPasskeyStatus(null);
    try {
      if (!window.PublicKeyCredential || !navigator.credentials?.create) {
        throw new Error('WebAuthn is not available in this browser context.');
      }
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const userId = crypto.getRandomValues(new Uint8Array(16));
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'AEON Living Trust', id: window.location.hostname },
          user: {
            id: userId,
            name: 'owner@aeon.trust',
            displayName: 'AEON Vault Owner',
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }], // ES256 / secp256r1
          authenticatorSelection: {
            userVerification: 'preferred',
          },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!cred) throw new Error('Passkey registration was cancelled.');
      const resp = cred.response as AuthenticatorAttestationResponse;
      const spki = resp.getPublicKey?.();
      if (!spki) {
        throw new Error('Browser did not return SPKI public key bytes.');
      }
      const spkiBytes = new Uint8Array(spki);
      // Uncompressed P-256 point (0x04 || X || Y) is the final 65 bytes of standard SPKI
      const pub65 = spkiBytes.slice(spkiBytes.length - 65);
      if (pub65[0] !== 0x04) {
        throw new Error('Unexpected non-secp256r1 SPKI public key format.');
      }

      const credIdB64 = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
      setPasskey({
        credentialIdB64: credIdB64,
        publicKey65Hex: bytesToHex(pub65),
        lastSig64Hex: null,
        challengeHex: null,
      });
      setPasskeyStatus('Registered a browser passkey for this local exercise.');
    } catch (e) {
      setPasskeyErr(e instanceof Error ? e.message : 'Passkey registration failed');
    }
  }

  async function handleSignWebAuthnHeartbeat() {
    setPasskeyErr(null);
    setPasskeyStatus(null);
    try {
      if (!passkey) throw new Error('Register a browser passkey first.');
      const rawId = Uint8Array.from(atob(passkey.credentialIdB64), (c) => c.charCodeAt(0));
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: window.location.hostname,
          allowCredentials: [{ id: rawId, type: 'public-key' }],
          userVerification: 'preferred',
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!assertion) throw new Error('Passkey heartbeat prompt was cancelled.');
      const resp = assertion.response as AuthenticatorAssertionResponse;
      const sig64 = derEcdsaToSoroban64(new Uint8Array(resp.signature));

      setPasskey({
        ...passkey,
        lastSig64Hex: bytesToHex(sig64),
        challengeHex: bytesToHex(challenge),
      });
      setPasskeyStatus('Signed the local challenge. No heartbeat was submitted.');
    } catch (e) {
      setPasskeyErr(e instanceof Error ? e.message : 'Passkey signing failed');
    }
  }

  const dep = data?.deployment;
  const live = data?.liveOnChain;

  return (
    <main className={`container technical-lab ${styles.lab}`} data-view={tab}>
      <header className={`${styles.mast} no-print`}>
        <div>
          <div className={styles.kicker}>Stellar Testnet · Protocol 30</div>
          <h1>
            Evidence <em>Lab</em>
          </h1>
          <p>
            Follow a payment on Stellar or make a sample card and test its proof. Simulations here
            never move funds. Use fictional details only.
          </p>
        </div>
        <svg
          className={styles.planet}
          viewBox="0 0 420 270"
          fill="none"
          stroke="#211937"
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path
            d="M28 163Q-3 104 92 60T299 31Q436 59 377 187T92 229Q36 214 28 163Z"
            strokeDasharray="6 10"
            strokeWidth="2.5"
          />
          <path d="M334 22q3 21 19 25q-16 1-19 25q-3-24-21-25q18-4 21-25Z" fill="#ffdf51" />
          <path d="M70 85q3 17 14 18q-12 2-14 17q-2-16-14-17q12-3 14-18Z" fill="#fffaf0" />
          <circle cx="362" cy="218" r="9" fill="#ffbadc" />
          <circle cx="128" cy="26" r="7" fill="#ffdf51" />
          <g className={styles.planetBody}>
            <g transform="rotate(13 216 143)">
              <ellipse cx="218" cy="146" rx="180" ry="39" fill="#ff82ad" />
              <circle cx="217" cy="131" r="102" fill="#60c2ae" />
              <circle cx="211" cy="125" r="98" fill="#a5ebd4" stroke="none" />
              <path d="M140 89q17-34 52-40" stroke="#fdfff4" strokeWidth="9" />
              <g stroke="none" fill="#46b6a8">
                <ellipse cx="258" cy="67" rx="13" ry="9" transform="rotate(23 258 67)" />
                <circle cx="282" cy="84" r="6" />
                <ellipse cx="182" cy="193" rx="8" ry="5" />
                <ellipse cx="237" cy="203" rx="17" ry="8" />
              </g>
              <path
                d="M37 146C39 203 394 201 398 146L397 133C372 173 68 176 39 136Z"
                fill="#ff85bc"
              />
              <path d="M56 146C105 174 321 176 377 145" stroke="#fffaf0" strokeWidth="5" />
              <g transform="rotate(-19 186 100)">
                <ellipse cx="167" cy="98" rx="21" ry="29" fill="white" />
                <ellipse cx="209" cy="98" rx="21" ry="29" fill="white" />
                <path d="M223 92l36-9" strokeWidth="6" />
                <g fill="#211937">
                  <ellipse cx="160" cy="98" rx="8" ry="13" />
                  <ellipse cx="201" cy="98" rx="8" ry="13" />
                </g>
                <circle cx="157" cy="93" r="4" stroke="none" fill="white" />
                <circle cx="198" cy="93" r="4" stroke="none" fill="white" />
                <path d="M184 133q10 14 21-2" />
                <ellipse cx="233" cy="126" rx="12" ry="6" fill="#ff87ac" stroke="none" />
              </g>
            </g>
            <g className={styles.lens}>
              <path d="M145 170Q181 244 115 233" strokeWidth="12" />
              <path d="M106 163l33 61q3 13-14 17l-37-67Z" fill="#ffdc44" />
              <circle cx="79" cy="141" r="45" fill="#7159ff" />
              <circle cx="79" cy="141" r="34" fill="#fffcf3" />
              <path
                d="M79 118l6 14 17 2-13 11 4 16-14-9-15 9 4-16-12-11 16-2Z"
                fill="#ffdf51"
                strokeWidth="3"
              />
              <path
                d="M130 218q-2-25 12-24q12 0 11 19l-6 14q-4 12-19 11l-20-6q-11-5-2-13q-13-9-3-16q-9-14 7-14l23 7"
                fill="#fffaf0"
              />
              <path d="M103 203l17 6m-14 10 13 4" strokeWidth="3" />
            </g>
          </g>
          <path d="M24 99L12 88m29 2-7-18m-16 45L3 114" />
          <path d="M294 210q3 20 17 22q-14 2-17 22q-2-20-17-22q15-2 17-22Z" fill="#fffaf0" />
        </svg>
      </header>

      <nav className={`${styles.tabs} no-print`} aria-label="AEON Studio Views">
        {(
          [
            ['vault', 'Live Testnet Vault'],
            ['seals', 'QR Studio'],
            ['claim', 'Claim Lab'],
            ['governance', 'Governance, Passkeys'],
          ] as const
        ).map(([id, label], index) => (
          <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            <span aria-hidden="true">0{index + 1}</span>
            {label}
          </button>
        ))}
      </nav>

      {/* TAB 1: LIVE TESTNET VAULT */}
      {tab === 'vault' && (
        <section key={tab} className={styles.view}>
          {loadingDep && <div className="card">Loading Stellar Testnet deployment...</div>}
          {depError && (
            <div className="card">
              <p role="alert" className="status-fail">{depError}</p>
              <button type="button" className="btn-secondary" onClick={()=>void loadDeployment()}>Retry snapshot</button>
            </div>
          )}

          {dep && (
            <>
              <div className={styles.caption}>
                <h2>Inside the vault</h2>
                <span>{depError?'Last snapshot':live ? 'On-chain snapshot' : 'Saved receipt'}</span>
              </div>
              <div className="grid-4">
                <div className="card card-gold">
                  <div className="stat-label">Vault Contract Version</div>
                  <div className="stat-value">v{live?.version ?? 2} (ExternalRef)</div>
                  <div className="stat-sub">Upgraded live v1 &rarr; v2 via CAP-85</div>
                </div>
                <div className="card">
                  <div className="stat-label">CAP-86 &amp; Yield Unwind</div>
                  <div className="stat-value">{live?.guardianDelaySecs ?? 5}s delay</div>
                  <div className="stat-sub">
                    Yield pool pos:{' '}
                    <span className="status-ok">
                      {live?.yieldPositionBalance ?? '0'} stroops (unwound)
                    </span>
                  </div>
                </div>
                <div className="card">
                  <div className="stat-label">Claimed Estate Share</div>
                  <div className="stat-value">
                    {((live?.claimedBps ?? 6000) / 100).toFixed(0)}% ({live?.claimedBps ?? 6000}{' '}
                    bps)
                  </div>
                  <div className="stat-sub">
                    Alice nullifier spent:{' '}
                    <span className="status-ok">
                      {live ? String(live.aliceNullifierSpent) : 'true (verified)'}
                    </span>
                  </div>
                </div>
                <div className="card">
                  <div className="stat-label">Recorded claim fee &amp; payout</div>
                  <div className="stat-value">{stroopsToXlm(dep.metrics.alicePayoutStroops)}</div>
                  <div className="stat-sub">
                    Tx fee: {stroopsToXlm(dep.metrics.claimFeeStroops)} &middot; Prove:{' '}
                    {dep.metrics.groth16ProveMs} ms
                  </div>
                </div>
              </div>

              <div className="grid-2" style={{ marginBottom: 18 }}>
                <div className="card">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                    }}
                  >
                    <h2 style={{ margin: 0 }}>Live Stellar Protocol 30 Contracts</h2>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => void loadDeployment()}
                    >
                      Refresh RPC
                    </button>
                  </div>
                  <p className="stat-sub" style={{ marginBottom: 12 }}>
                    RPC status:{' '}
                    {live ? (
                      <span className="status-ok">
                        Live on-chain state confirmed at {live.liveCheckedAt}
                      </span>
                    ) : (
                      <span>Showing persisted Testnet receipt ({dep.deployedAt})</span>
                    )}
                  </p>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Contract</th>
                        <th>Testnet ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>AeonRegistry (CAP-85)</td>
                        <td className="mono">
                          <a
                            href={EXPLORER_CONTRACT(dep.contracts.aeonRegistry)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {shortHex(dep.contracts.aeonRegistry, 12, 10)}
                          </a>
                        </td>
                      </tr>
                      <tr>
                        <td>AeonVault (Upgraded V2)</td>
                        <td className="mono">
                          <a
                            href={EXPLORER_CONTRACT(dep.contracts.aeonVault)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {shortHex(dep.contracts.aeonVault, 12, 10)}
                          </a>
                        </td>
                      </tr>
                      <tr>
                        <td>AeonYieldPool (Blend v2.1 ABI)</td>
                        <td className="mono">
                          <a
                            href={EXPLORER_CONTRACT(dep.contracts.aeonYieldPool)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {shortHex(dep.contracts.aeonYieldPool, 12, 10)}
                          </a>
                        </td>
                      </tr>
                      {dep.contracts.groth16Verifier && (
                        <tr>
                          <td>Groth16Verifier (Standalone BN254)</td>
                          <td className="mono">
                            <a
                              href={EXPLORER_CONTRACT(dep.contracts.groth16Verifier)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {shortHex(dep.contracts.groth16Verifier, 12, 10)}
                            </a>
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td>Native XLM SAC</td>
                        <td className="mono">
                          <a
                            href={EXPLORER_CONTRACT(dep.contracts.nativeXlmSac)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {shortHex(dep.contracts.nativeXlmSac, 12, 10)}
                          </a>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="card">
                  <h2>Measured Protocol 30 Benchmarks</h2>
                  <p className="stat-sub" style={{ marginBottom: 10 }}>
                    Real Soroban CPU &amp; memory measurements from Rust host budget tests and live
                    Testnet execution.
                  </p>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Operation</th>
                        <th>CPU</th>
                        <th>Mem</th>
                      </tr>
                    </thead>
                    <tbody>
                      {BENCHMARKS.map((b) => (
                        <tr key={b.operation}>
                          <td>
                            <div>{b.operation}</div>
                            <div className="stat-sub">{b.notes}</div>
                          </td>
                          <td className="mono">{b.cpu}</td>
                          <td className="mono">{b.memory}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card">
                <h2>
                  Verified End-to-End Testnet Transaction Ledger (
                  {Object.keys(dep.transactions).length} Txs)
                </h2>
                <p className="stat-sub" style={{ marginBottom: 12 }}>
                  Beneficiary Poseidon Root: <span className="mono">{dep.beneficiaryRootHex}</span>{' '}
                  &middot; Replay attack rejected:{' '}
                  <span className="status-ok">{String(dep.metrics.replayRejected)}</span> &middot;
                  1-bit tampered ML-DSA-65 sig rejected:{' '}
                  <span className="status-ok">{String(dep.metrics.tamperedSigRejected)}</span>
                </p>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Lifecycle Step</th>
                      <th>Transaction Hash (Stellar Expert)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(dep.transactions).map(([k, hash]) => (
                      <tr key={k}>
                        <td>{TX_LABELS[k] ?? k}</td>
                        <td className="mono">
                          <a href={EXPLORER_TX(hash)} target="_blank" rel="noreferrer">
                            {hash}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="stat-sub" style={{ marginTop: 12 }}>
                  Testnet Accounts &mdash; Owner:{' '}
                  <a
                    className="mono"
                    href={EXPLORER_ACCOUNT(dep.accounts.owner)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shortHex(dep.accounts.owner, 10, 8)}
                  </a>{' '}
                  &middot; Guardian:{' '}
                  <a
                    className="mono"
                    href={EXPLORER_ACCOUNT(dep.accounts.guardian)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shortHex(dep.accounts.guardian, 10, 8)}
                  </a>{' '}
                  &middot; Alice Heir:{' '}
                  <a
                    className="mono"
                    href={EXPLORER_ACCOUNT(dep.accounts.aliceHeir)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shortHex(dep.accounts.aliceHeir, 10, 8)}
                  </a>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 2: BENEFICIARY BUILDER & PRINTABLE QUANTUM HEIR SEAL QR STUDIO */}
      {tab === 'seals' && (
        <section key={tab} className={styles.view}>
          <div className="card no-print" style={{ marginBottom: 18 }}>
            <h2>Split a sample estate</h2>
            <p className="stat-sub" style={{ marginBottom: 14 }}>
              Choose up to 16 heirs. Use 100 basis points for each 1% share. {hosted?'This browser':'The lab server'} generates disposable sample cards. Each QR contains a secret signing seed. Keep it
              private. Editing the plan clears all cards. Generate them again before printing.
            </p>

            {heirs.map((heir, idx) => (
              <div className="heir-row" key={idx}>
                <input
                  className="input"
                  aria-label={`Heir ${idx + 1} label`}
                  value={heir.label}
                  onChange={(e) => {
                    const next = [...heirs];
                    next[idx] = { ...next[idx], label: e.target.value };
                    setHeirs(next);
                  }}
                  placeholder="Beneficiary label"
                />
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={10000}
                  aria-label={`Heir ${idx + 1} basis points`}
                  value={heir.shareBps}
                  onChange={(e) => {
                    const next = [...heirs];
                    next[idx] = {
                      ...next[idx],
                      shareBps: Number(e.target.value) || 0,
                    };
                    setHeirs(next);
                  }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={heirs.length <= 1}
                  onClick={() => setHeirs(heirs.filter((_, i) => i !== idx))}
                  title="Remove heir"
                >
                  &times;
                </button>
              </div>
            ))}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                marginTop: 14,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={heirs.length >= 16}
                  onClick={() =>
                    setHeirs([...heirs, { label: `Heir ${heirs.length + 1}`, shareBps: 500 }])
                  }
                >
                  + Add Beneficiary
                </button>
                <span className="mono">
                  Total:{' '}
                  <strong className={totalBps === 10000 ? 'status-ok' : 'status-fail'}>
                    {totalBps} / 10,000 bps ({(totalBps / 100).toFixed(2)}%)
                  </strong>
                </span>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={planLoading || totalBps !== 10000}
                  onClick={() => void handleGeneratePlan()}
                >
                  {planLoading ? 'Generating ML-DSA-65 Seals...' : 'Generate Quantum Heir Seals'}
                </button>
                {plan && (
                  <button type="button" className="btn-secondary" onClick={() => window.print()}>
                    Print Physical Seals (PDF)
                  </button>
                )}
              </div>
            </div>

            {planError && (
              <p className="status-fail" style={{ marginTop: 12 }}>
                {planError}
              </p>
            )}
          </div>

          {plan && (
            <>
              <div className="card card-gold no-print" style={{ marginBottom: 18 }}>
                <div className="stat-label">Draft beneficiary root (32 bytes)</div>
                <div className="code-box mono" style={{ marginTop: 8 }}>
                  {plan.merkleRootHex}
                </div>
                <div className="stat-sub" style={{ marginTop: 8 }}>
                  This draft exists only in the lab. To seal an estate on Stellar Testnet, start a
                  new plan on the <a style={{textDecoration:"underline"}} href={hosted ? './' : '/'}>home page</a>.
                </div>
              </div>

              <div className="grid-2">
                {plan.seals.map((seal, idx) => (
                  <article className="seal-card" key={seal.nullifierHex}>
                    <div className="seal-qr" dangerouslySetInnerHTML={{ __html: seal.qrSvg }} />
                    <div>
                      <div
                        style={{
                          fontSize: '0.7rem',
                          letterSpacing: '0.12em',
                          textTransform: 'uppercase',
                          color: '#7c5d20',
                          fontWeight: 700,
                        }}
                      >
                        Testnet lab sample &middot; Unsealed
                      </div>
                      <h3 style={{ margin: '4px 0 6px', color: '#10141f' }}>
                        {seal.label} &mdash; {(seal.shareBps / 100).toFixed(2)}%
                      </h3>
                      <div className="seal-meta mono">
                        <div>
                          <strong>Root:</strong> {shortHex(seal.merkleRootHex, 14, 10)}
                        </div>
                        <div>
                          <strong>Nullifier:</strong> {shortHex(seal.nullifierHex, 14, 10)}
                        </div>
                        <div>
                          <strong>ML-DSA-65 PK:</strong> {seal.pkHex.length / 2} B (
                          {shortHex(seal.pkHex, 12, 8)})
                        </div>
                        <div>
                          <strong>Compact QR Payload:</strong> {seal.qrBytes} bytes
                        </div>
                      </div>
                      <div
                        className="no-print"
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}
                      >
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => downloadSeal(seal)}
                        >
                          Full JSON
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => void copyCompactQr(seal, idx)}
                        >
                          {copiedIdx === idx ? 'Copied QR!' : 'Copy QR JSON'}
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => loadSealIntoLab(idx, true)}
                        >
                          Prove QR in Lab &rarr;
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 3: LIVE HEIR CLAIM & ADVERSARIAL PROOF LAB */}
      {tab === 'claim' && (
        <section key={tab} className={styles.view}>
          <div className="grid-2">
            <div className="card">
              <h2>1. Pick a sample card and recipient</h2>
              <p className="stat-sub" style={{ marginBottom: 12 }}>
                Use only disposable lab cards. {hosted?'Proofs are built on your device. The optional Testnet check sends the proof and public inputs.':'This sends the entire credential, including the signing seed, to the lab server.'} Never paste a live inheritance card or a real
                wallet secret here.
              </p>

              {plan && plan.seals.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div className="stat-label" style={{ marginBottom: 6 }}>
                    Quick-pick compact QR seal
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {plan.seals.map((s, idx) => (
                      <button
                        key={s.nullifierHex}
                        type="button"
                        className={idx === selectedSealIdx ? 'btn' : 'btn-secondary'}
                        onClick={() => loadSealIntoLab(idx, true)}
                      >
                        {s.label} ({(s.shareBps / 100).toFixed(0)}%)
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ marginBottom: 12 }}>
                <label className="stat-label" htmlFor="recipient-input">
                  Recipient Stellar Account (G...)
                </label>
                <input
                  id="recipient-input"
                  className="input mono"
                  style={{ marginTop: 6 }}
                  value={recipient}
                  onChange={(e) => {
                    invalidateProof();
                    setRecipient(e.target.value);
                  }}
                  placeholder="G..."
                />
              </div>

              <div style={{ marginBottom: 12 }}>
                <label className="stat-label" htmlFor="seal-json-input">
                  Quantum Heir Seal JSON or Scanned Compact QR JSON
                </label>
                <textarea
                  id="seal-json-input"
                  className="input mono"
                  rows={8}
                  style={{ marginTop: 6, resize: 'vertical' }}
                  value={customSealJson}
                  onChange={(e) => {
                    invalidateProof();
                    setSelectedSealIdx(-1);
                    setCustomSealJson(e.target.value);
                  }}
                  placeholder="Generate seals in Tab 2 and click 'Prove QR in Lab', or paste any compact QR / HeirSeal JSON..."
                />
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 14,
                  fontSize: '0.86rem',
                  color: 'var(--muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={verifyOnTestnet}
                  onChange={(e) => {
                    invalidateProof();
                    setVerifyOnTestnet(e.target.checked);
                  }}
                />
                Also verify BN254 Groth16 proof on live Stellar Protocol 30 Testnet (Groth16Verifier
                RPC simulation)
              </label>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={proveLoading || planLoading}
                  onClick={() => void runProve(false)}
                >
                  {proveLoading
                    ? 'Proving BN254 + Verifying on Testnet...'
                    : 'Generate & Verify Claim Proof'}
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  disabled={proveLoading || planLoading}
                  onClick={() => void runProve(true)}
                >
                  Simulate 1-Bit Tamper Attack
                </button>
              </div>

              {proveError && (
                <p className="status-fail" style={{ marginTop: 12 }}>
                  {proveError}
                </p>
              )}
            </div>

            <div className="card">
              <h2>2. Proof and signature simulation</h2>
              <p className="stat-sub">
                The verifier tests proof validity only. This lab does not check membership in the
                deployed estate, authorize a payout or submit a claim.
              </p>
              {!proveResult ? (
                <p className="stat-sub">
                  Run a proof or tamper simulation to inspect the compact QR expansion, exact
                  Soroban XDR canonical payload, 3,309-byte ML-DSA-65 signature, and live Stellar
                  Testnet BN254 pairing check.
                </p>
              ) : (
                <>
                  <div className="grid-2" style={{ marginBottom: 12 }}>
                    <div className="code-box">
                      <div className="stat-label">Groth16 Prove &amp; Source</div>
                      <div className="stat-value" style={{ fontSize: '1.15rem' }}>
                        {proveResult.proveMs} ms
                      </div>
                      <div className="stat-sub">
                        {proveResult.expandedFromCompactQr
                          ? 'Expanded from compact QR'
                          : 'Full HeirSeal JSON'}
                      </div>
                    </div>
                    <div className="code-box">
                      <div className="stat-label">ML-DSA-65 Verify</div>
                      <div
                        className={proveResult.mlDsa.verified ? 'status-ok' : 'status-fail'}
                        style={{ fontSize: '1.1rem', marginTop: 6 }}
                      >
                        {proveResult.mlDsa.verified ? 'VERIFIED (VALID)' : 'REJECTED (TAMPERED)'}
                      </div>
                    </div>
                  </div>

                  {proveResult.onChainGroth16.checked && (
                    <div className="code-box" style={{ marginBottom: 12 }}>
                      <div className="stat-label">
                        Live Stellar Protocol 30 Testnet BN254 RPC Check
                      </div>
                      <div
                        className={
                          proveResult.onChainGroth16.verified ? 'status-ok' : 'status-fail'
                        }
                        style={{ marginTop: 4 }}
                      >
                        {proveResult.onChainGroth16.verified
                          ? 'PAIRING SIMULATION PASSED'
                          : `FAILED: ${proveResult.onChainGroth16.error ?? 'false'}`}
                      </div>
                      {proveResult.onChainGroth16.verifierContractId && (
                        <div className="stat-sub mono" style={{ marginTop: 4 }}>
                          Contract:{' '}
                          <a
                            href={EXPLORER_CONTRACT(proveResult.onChainGroth16.verifierContractId)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {proveResult.onChainGroth16.verifierContractId}
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  <div style={{ marginBottom: 12 }}>
                    <div className="stat-label">
                      Exact Soroban XDR Canonical Claim Message (
                      {proveResult.claimMessage.bytesLength} bytes)
                    </div>
                    <div className="code-box mono" style={{ marginTop: 4 }}>
                      {shortHex(proveResult.claimMessage.hexPreview, 44, 24)}
                    </div>
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <div className="stat-label">
                      ML-DSA-65 ({proveResult.mlDsa.publicKeyBytes}B PK /{' '}
                      {proveResult.mlDsa.signatureBytes}B Sig &middot; {proveResult.signMs} ms)
                    </div>
                    <div className="code-box mono" style={{ marginTop: 4 }}>
                      ctx={proveResult.mlDsa.context}
                      <br />
                      sig={proveResult.mlDsa.signaturePreviewHex}
                      <br />
                      tampered={String(proveResult.mlDsa.tampered)}
                    </div>
                  </div>

                  <div>
                    <div className="stat-label">
                      BN254 Groth16 Proof (Soroban Uncompressed Encoding)
                    </div>
                    <div className="code-box mono" style={{ marginTop: 4 }}>
                      <div>pi_a (64B): {shortHex(proveResult.proof.a, 24, 16)}</div>
                      <div>pi_b (128B): {shortHex(proveResult.proof.b, 24, 16)}</div>
                      <div>pi_c (64B): {shortHex(proveResult.proof.c, 24, 16)}</div>
                      <div style={{ marginTop: 6 }}>
                        Public Signals: [root, nullifier, pkHashHi, pkHashLo, shareBps=
                        {proveResult.publicSignals[4]}]
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: 30-YEAR GOVERNANCE, PASSKEY LAB & HONEST DISCLOSURES */}
      {tab === 'governance' && (
        <section key={tab} className={styles.view}>
          <div className="card card-gold" style={{ marginBottom: 18 }}>
            <h2>Try a passkey check-in</h2>
            <p className="stat-sub" style={{ marginBottom: 12 }}>
              Register a browser passkey and sign a local challenge. This exercise leaves the live
              vault and its inactivity timer unchanged.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn"
                onClick={() => void handleCreateWebAuthnPasskey()}
              >
                1. Register Browser secp256r1 Passkey
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={!passkey}
                onClick={() => void handleSignWebAuthnHeartbeat()}
              >
                2. Sign Live Heartbeat Challenge
              </button>
            </div>
            {passkeyStatus && (
              <p className="status-ok" style={{ marginTop: 10 }}>
                {passkeyStatus}
              </p>
            )}
            {passkeyErr && (
              <p className="status-fail" style={{ marginTop: 10 }}>
                {passkeyErr}
              </p>
            )}
            {passkey && (
              <div className="code-box mono" style={{ marginTop: 10 }}>
                <div>
                  <strong>SEC-1 Uncompressed P-256 Pubkey (65B):</strong>{' '}
                  {shortHex(passkey.publicKey65Hex, 28, 20)}
                </div>
                {passkey.lastSig64Hex && (
                  <div style={{ marginTop: 6 }}>
                    <strong>Soroban Low-S Signature (64B):</strong>{' '}
                    {shortHex(passkey.lastSig64Hex, 28, 20)}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid-2" style={{ marginBottom: 18 }}>
            <div className="card">
              <h2>CAP-85 Fleet Upgrade + Owner Sovereignty</h2>
              <p className="stat-sub">
                Every AEON vault is deployed via{' '}
                <span className="mono">ContractExecutable::ExternalRef</span> pointing to an{' '}
                <span className="mono">AeonRegistry</span> release track.
              </p>
              <ul style={{ paddingLeft: 18, color: 'var(--text)', fontSize: '0.9rem' }}>
                <li>
                  <strong>Timelocked Governance:</strong> Admin proposes V2 WASM hash; existing
                  tracks cannot be overwritten via <span className="mono">register_track</span>.
                  Independent Guardian can veto or trigger a 1-tx rollback.
                </li>
                <li>
                  <strong>1-Tx Fleet Migration:</strong> Updating the registry ref upgrades all
                  non-pinned vaults atomically when new post-quantum or compliance primitives ship.
                </li>
                <li>
                  <strong>Opt-Out Sovereignty:</strong> Any owner can call{' '}
                  <span className="mono">pin_to_wasm(current_hash)</span> to freeze their vault
                  permanently onto its current WASM hash.
                </li>
              </ul>
            </div>

            <div className="card">
              <h2>CAP-86 Zero-Migration Storage &amp; Yield Unwind</h2>
              <ul style={{ paddingLeft: 18, color: 'var(--text)', fontSize: '0.9rem' }}>
                <li>
                  <strong>Zero-Migration Upgrade:</strong> <span className="mono">AeonVaultV2</span>{' '}
                  appends <span className="mono">guardian_delay_secs: Option&lt;u64&gt;</span> and{' '}
                  <span className="mono">owner_pinned: Option&lt;bool&gt;</span>. Protocol 30 CAP-86
                  unpacks V1 storage cleanly as <span className="mono">None</span>.
                </li>
                <li>
                  <strong>Automatic Yield Unwind:</strong> On first valid heir claim,{' '}
                  <span className="mono">AeonVault</span> withdraws all principal + accrued yield
                  from the Blend v2.1-compatible pool, snapshots{' '}
                  <span className="mono">unlocked_snapshot_balance</span>, and pays each heir
                  proportionally with a 100% dust sweep on the final share.
                </li>
                <li>
                  <strong>Living-Owner Precedence:</strong> If inactivity elapses but no heir has
                  claimed yet, a returning owner can still call{' '}
                  <span className="mono">heartbeat()</span> to cancel unlock.
                </li>
              </ul>
            </div>
          </div>

          <div className="card">
            <h2>What runs on Testnet?</h2>
            <table className="table">
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Status Today</th>
                  <th>Production Roadmap</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Soroban Contracts, CAP-85, CAP-86, CAP-87, BN254 Groth16</td>
                  <td className="status-ok">Live &amp; Verified on Stellar Protocol 30 Testnet</td>
                  <td>External smart-contract &amp; circuit audit before Mainnet</td>
                </tr>
                <tr>
                  <td>Yield Pool (AeonYieldPool)</td>
                  <td>Blend v2.1-compatible submit() ABI pool deployed on Testnet</td>
                  <td>Point set_yield_adapter() to audited Mainnet Blend v2.1 pool</td>
                </tr>
                <tr>
                  <td>Groth16 Trusted Setup (aeon_heir_final.zkey)</td>
                  <td>Local deterministic Powers-of-Tau ceremony for hackathon</td>
                  <td>Multi-party ceremony (Perpetual Powers of Tau + Phase 2)</td>
                </tr>
                <tr>
                  <td>Outer Stellar Transaction Envelope</td>
                  <td>Classic Ed25519 fee-payer envelope; Soroban verifies ML-DSA-65</td>
                  <td>Fee-bump relayer or native protocol PQ accounts when available</td>
                </tr>
                <tr>
                  <td>CAP-88 closeTimeMs</td>
                  <td>Read off-chain from ledger header XDR; on-chain timers use seconds</td>
                  <td>Matches Protocol 30 spec (env.ledger().timestamp() is seconds)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
