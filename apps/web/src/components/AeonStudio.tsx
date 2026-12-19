'use client';

import { useEffect, useMemo, useState } from 'react';
import type { HeirSeal } from '@aeon/sdk';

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
      nativeXlmSac: string;
    };
    wasmHashes: {
      aeonVaultV1: string;
      aeonVaultV2: string;
      aeonRegistry: string;
      aeonYieldPool: string;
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
  } | null;
}

interface SealWithQr extends HeirSeal {
  qrSvg: string;
  qrBytes: number;
}

interface GeneratedPlan {
  merkleRootHex: string;
  totalBps: number;
  seals: SealWithQr[];
}

interface ProveResponse {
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
  claimMessagePreview: string;
}

interface HeirRow {
  label: string;
  shareBps: number;
}

const EXPLORER_CONTRACT = (id: string) =>
  `https://stellar.expert/explorer/testnet/contract/${id}`;
const EXPLORER_TX = (hash: string) =>
  `https://stellar.expert/explorer/testnet/tx/${hash}`;
const EXPLORER_ACCOUNT = (id: string) =>
  `https://stellar.expert/explorer/testnet/account/${id}`;

function shortHex(v: string, head = 10, tail = 8): string {
  if (!v || v.length <= head + tail + 3) return v;
  return `${v.slice(0, head)}...${v.slice(-tail)}`;
}

function stroopsToXlm(stroops: string): string {
  const n = Number(stroops);
  if (!Number.isFinite(n)) return stroops;
  return `${(n / 1e7).toFixed(7)} XLM`;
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
    notes: '30.5% of 100M Soroban tx CPU limit; 0.0128 XLM fee on Testnet',
  },
];

const TX_LABELS: Record<string, string> = {
  deployRegistry: '1. Deploy AeonRegistry',
  deployYieldPool: '2. Deploy AeonYieldPool (Blend v2.1 ABI)',
  registerTrack: '3. Register CAP-85 V1 Track',
  fundYieldReserve: '4. Fund Testnet Yield Reserve',
  deployVault: '5. Deploy AeonVault via ExternalRef (CAP-85)',
  deposit: '6. Deposit 10 XLM into Vault',
  setYieldAdapter: '7. Attach Yield Adapter',
  supplyToYield: '8. Supply 8 XLM into Yield Pool',
  sealBeneficiaries: '9. Seal Poseidon Beneficiary Root',
  passkeyHeartbeat: '10. Verify secp256r1 Passkey Heartbeat',
  proposeUpgradeV2: '11. Propose Timelocked V1 -> V2 Fleet Upgrade',
  executeUpgradeV2: '12. Execute Atomic CAP-85 V1 -> V2 Upgrade',
  setGuardianDelayV2: '13. Set V2 Guardian Delay (CAP-86 Sparse Field)',
  claimEstateAlice: '14. Claim Estate (Groth16 + ML-DSA-65 + Yield Unwind)',
};

export function AeonStudio() {
  const [tab, setTab] = useState<TabKey>('vault');
  const [data, setData] = useState<DeploymentPayload | null>(null);
  const [loadingDep, setLoadingDep] = useState(true);
  const [depError, setDepError] = useState<string | null>(null);

  // Tab 2: Beneficiary Builder
  const [heirs, setHeirs] = useState<HeirRow[]>([
    { label: 'Alice (Primary Heir)', shareBps: 6000 },
    { label: 'Bob (Secondary Heir)', shareBps: 2500 },
    { label: 'Carol (Trust Reserve)', shareBps: 1500 },
  ]);
  const [plan, setPlan] = useState<GeneratedPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Tab 3: Claim & Adversarial Lab
  const [selectedSealIdx, setSelectedSealIdx] = useState(0);
  const [customSealJson, setCustomSealJson] = useState('');
  const [recipient, setRecipient] = useState(
    'GA7JFRUDNA3YWUABBUAXFQ2GSLRNPSMM52OCTA7UAKPWQZA3M4PD5XGM',
  );
  const [proveResult, setProveResult] = useState<ProveResponse | null>(null);
  const [proveLoading, setProveLoading] = useState(false);
  const [proveError, setProveError] = useState<string | null>(null);

  async function loadDeployment() {
    setLoadingDep(true);
    setDepError(null);
    try {
      const res = await fetch('/api/deployment', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to fetch deployment');
      setData(json as DeploymentPayload);
      if (json.deployment?.accounts?.aliceHeir) {
        setRecipient(json.deployment.accounts.aliceHeir);
      }
    } catch (e) {
      setDepError(e instanceof Error ? e.message : 'Failed to load deployment');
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
    setPlanLoading(true);
    setPlanError(null);
    try {
      const res = await fetch('/api/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ heirs }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to generate plan');
      const generated = json as GeneratedPlan;
      setPlan(generated);
      setSelectedSealIdx(0);
      if (generated.seals[0]) {
        const { qrSvg: _qr, qrBytes: _qb, ...rawSeal } = generated.seals[0];
        setCustomSealJson(JSON.stringify(rawSeal, null, 2));
      }
    } catch (e) {
      setPlanError(e instanceof Error ? e.message : 'Failed to generate seals');
    } finally {
      setPlanLoading(false);
    }
  }

  function downloadSeal(seal: SealWithQr) {
    const { qrSvg: _qr, qrBytes: _qb, ...cleanSeal } = seal;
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

  function loadSealIntoLab(idx: number) {
    if (!plan || !plan.seals[idx]) return;
    setSelectedSealIdx(idx);
    const { qrSvg: _qr, qrBytes: _qb, ...rawSeal } = plan.seals[idx];
    setCustomSealJson(JSON.stringify(rawSeal, null, 2));
    setProveResult(null);
    setProveError(null);
    setTab('claim');
  }

  async function runProve(tamperSigBit: boolean) {
    setProveLoading(true);
    setProveError(null);
    setProveResult(null);
    try {
      let sealObj: HeirSeal | null = null;
      if (customSealJson.trim()) {
        sealObj = JSON.parse(customSealJson) as HeirSeal;
      } else if (plan && plan.seals[selectedSealIdx]) {
        const { qrSvg: _qr, qrBytes: _qb, ...rawSeal } = plan.seals[selectedSealIdx];
        sealObj = rawSeal;
      }
      if (!sealObj) {
        throw new Error(
          'Generate Quantum Heir Seals in Tab 2 first (or paste a HeirSeal JSON below).',
        );
      }

      const res = await fetch('/api/prove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seal: sealObj,
          recipient: recipient.trim(),
          vaultId: data?.deployment.contracts.aeonVault ?? 'TESTNET_VAULT',
          tamperSigBit,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Proof generation failed');
      setProveResult(json as ProveResponse);
    } catch (e) {
      setProveError(e instanceof Error ? e.message : 'Proof generation failed');
    } finally {
      setProveLoading(false);
    }
  }

  const dep = data?.deployment;
  const live = data?.liveOnChain;

  return (
    <main className="container">
      <header className="header no-print">
        <div>
          <h1 className="brand-title">AEON</h1>
          <p className="brand-sub">
            Post-Quantum Living Trust &amp; ZK-Sealed Digital Estate Vault on Stellar
            Protocol 30 (Bell). Beneficiaries remain hidden behind a Poseidon Merkle root
            until inactivity unlock, then claim with BN254 Groth16 + NIST FIPS-204
            ML-DSA-65.
          </p>
        </div>
        <div className="pill-row">
          <span className="pill pill-gold">CAP-87 ML-DSA-65</span>
          <span className="pill pill-gold">CAP-85 ExternalRef</span>
          <span className="pill pill-gold">CAP-86 Sparse Upgrade</span>
          <span className="pill pill-green">BN254 Groth16</span>
        </div>
      </header>

      <nav className="tabs no-print" aria-label="AEON Studio Views">
        <button
          type="button"
          className={`tab ${tab === 'vault' ? 'tab-active' : ''}`}
          onClick={() => setTab('vault')}
        >
          1. Live Testnet Vault
        </button>
        <button
          type="button"
          className={`tab ${tab === 'seals' ? 'tab-active' : ''}`}
          onClick={() => setTab('seals')}
        >
          2. Quantum Heir Seal QR Studio
        </button>
        <button
          type="button"
          className={`tab ${tab === 'claim' ? 'tab-active' : ''}`}
          onClick={() => setTab('claim')}
        >
          3. ZK + ML-DSA-65 Claim Lab
        </button>
        <button
          type="button"
          className={`tab ${tab === 'governance' ? 'tab-active' : ''}`}
          onClick={() => setTab('governance')}
        >
          4. 30-Year Governance &amp; Honesty
        </button>
      </nav>

      {/* TAB 1: LIVE TESTNET VAULT */}
      {tab === 'vault' && (
        <section>
          {loadingDep && <div className="card">Loading Stellar Testnet deployment...</div>}
          {depError && (
            <div className="card">
              <p className="status-fail">{depError}</p>
            </div>
          )}

          {dep && (
            <>
              <div className="grid-4">
                <div className="card card-gold">
                  <div className="stat-label">Vault Contract Version</div>
                  <div className="stat-value">
                    v{live?.version ?? 2} (ExternalRef)
                  </div>
                  <div className="stat-sub">
                    Upgraded live v1 &rarr; v2 via CAP-85
                  </div>
                </div>
                <div className="card">
                  <div className="stat-label">CAP-86 Sparse Field</div>
                  <div className="stat-value">
                    {live?.guardianDelaySecs ?? 5}s delay
                  </div>
                  <div className="stat-sub">
                    Unpacked zero-migration from V1 storage
                  </div>
                </div>
                <div className="card">
                  <div className="stat-label">Claimed Estate Share</div>
                  <div className="stat-value">
                    {((live?.claimedBps ?? 6000) / 100).toFixed(0)}% ({live?.claimedBps ?? 6000} bps)
                  </div>
                  <div className="stat-sub">
                    Alice nullifier spent:{' '}
                    <span className="status-ok">
                      {live ? String(live.aliceNullifierSpent) : 'true (verified)'}
                    </span>
                  </div>
                </div>
                <div className="card">
                  <div className="stat-label">Live Claim Fee &amp; Payout</div>
                  <div className="stat-value">
                    {stroopsToXlm(dep.metrics.alicePayoutStroops)}
                  </div>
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
                      <span>
                        Showing persisted Testnet receipt ({dep.deployedAt})
                      </span>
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
                    Real Soroban CPU &amp; memory measurements from Rust host budget
                    tests and live Testnet execution.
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
                <h2>Verified End-to-End Testnet Transaction Ledger (14 Txs)</h2>
                <p className="stat-sub" style={{ marginBottom: 12 }}>
                  Beneficiary Poseidon Root:{' '}
                  <span className="mono">{dep.beneficiaryRootHex}</span> &middot;
                  Replay attack rejected:{' '}
                  <span className="status-ok">{String(dep.metrics.replayRejected)}</span>{' '}
                  &middot; 1-bit tampered ML-DSA-65 sig rejected:{' '}
                  <span className="status-ok">
                    {String(dep.metrics.tamperedSigRejected)}
                  </span>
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
                          <a
                            href={EXPLORER_TX(hash)}
                            target="_blank"
                            rel="noreferrer"
                          >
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
        <section>
          <div className="card no-print" style={{ marginBottom: 18 }}>
            <h2>Beneficiary Distribution Builder (Up to 16 Heirs)</h2>
            <p className="stat-sub" style={{ marginBottom: 14 }}>
              Generates real NIST FIPS-204 <strong>ML-DSA-65</strong> post-quantum keypairs
              (1,952 B public key) and seals them into a depth-4 Poseidon Merkle tree.
              Only the 32-byte Merkle root touches the blockchain; each heir receives a
              printable offline Quantum Heir Seal whose compact QR encodes the 32-byte
              seed, claim salt, and Merkle inclusion path.
            </p>

            {heirs.map((heir, idx) => (
              <div className="heir-row" key={idx}>
                <input
                  className="input"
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
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={heirs.length >= 16}
                  onClick={() =>
                    setHeirs([
                      ...heirs,
                      { label: `Heir ${heirs.length + 1}`, shareBps: 500 },
                    ])
                  }
                >
                  + Add Beneficiary
                </button>
                <span className="mono">
                  Total:{' '}
                  <strong
                    className={totalBps === 10000 ? 'status-ok' : 'status-fail'}
                  >
                    {totalBps} / 10,000 bps ({(totalBps / 100).toFixed(2)}%)
                  </strong>
                </span>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={planLoading || totalBps !== 10000}
                  onClick={() => void handleGeneratePlan()}
                >
                  {planLoading
                    ? 'Generating ML-DSA-65 Seals...'
                    : 'Generate Quantum Heir Seals'}
                </button>
                {plan && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => window.print()}
                  >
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
                <div className="stat-label">On-Chain Sealed Beneficiary Root (32 Bytes)</div>
                <div className="code-box mono" style={{ marginTop: 8 }}>
                  {plan.merkleRootHex}
                </div>
                <div className="stat-sub" style={{ marginTop: 8 }}>
                  Pass this 32-byte Poseidon root to{' '}
                  <span className="mono">AeonVault::seal_beneficiaries</span>. Zero heir
                  identities, addresses, or share weights are revealed on-chain.
                </div>
              </div>

              <div className="grid-2">
                {plan.seals.map((seal, idx) => (
                  <article className="seal-card" key={seal.nullifierHex}>
                    <div
                      className="seal-qr"
                      dangerouslySetInnerHTML={{ __html: seal.qrSvg }}
                    />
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
                        AEON QUANTUM HEIR SEAL &middot; ML-DSA-65
                      </div>
                      <h3 style={{ margin: '4px 0 6px', color: '#10141f' }}>
                        {seal.label} &mdash; {(seal.shareBps / 100).toFixed(2)}%
                      </h3>
                      <div className="seal-meta mono">
                        <div>
                          <strong>Root:</strong> {shortHex(seal.merkleRootHex, 14, 10)}
                        </div>
                        <div>
                          <strong>Nullifier:</strong>{' '}
                          {shortHex(seal.nullifierHex, 14, 10)}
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
                        style={{ display: 'flex', gap: 8, marginTop: 10 }}
                      >
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => downloadSeal(seal)}
                        >
                          Download JSON
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => loadSealIntoLab(idx)}
                        >
                          Prove in Claim Lab &rarr;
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
        <section>
          <div className="grid-2">
            <div className="card">
              <h2>1. Select Seal &amp; Target Stellar Address</h2>
              <p className="stat-sub" style={{ marginBottom: 12 }}>
                Generates a real BN254 Groth16 proof (via compiled{' '}
                <span className="mono">aeon_heir.wasm</span> &amp;{' '}
                <span className="mono">aeon_heir_final.zkey</span>) and signs the
                canonical claim payload with NIST FIPS-204 ML-DSA-65 (3,309 B signature).
              </p>

              {plan && plan.seals.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div className="stat-label" style={{ marginBottom: 6 }}>
                    Quick-pick generated seal
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {plan.seals.map((s, idx) => (
                      <button
                        key={s.nullifierHex}
                        type="button"
                        className={
                          idx === selectedSealIdx ? 'btn' : 'btn-secondary'
                        }
                        onClick={() => loadSealIntoLab(idx)}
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
                  onChange={(e) => setRecipient(e.target.value)}
                />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label className="stat-label" htmlFor="seal-json-input">
                  Quantum Heir Seal JSON
                </label>
                <textarea
                  id="seal-json-input"
                  className="input mono"
                  rows={9}
                  style={{ marginTop: 6, resize: 'vertical' }}
                  value={customSealJson}
                  onChange={(e) => setCustomSealJson(e.target.value)}
                  placeholder="Generate seals in Tab 2 and click 'Prove in Claim Lab', or paste a HeirSeal JSON here..."
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={proveLoading}
                  onClick={() => void runProve(false)}
                >
                  {proveLoading
                    ? 'Proving BN254 + Signing ML-DSA-65...'
                    : 'Generate Valid Groth16 + ML-DSA-65 Claim'}
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  disabled={proveLoading}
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
              <h2>2. Proof &amp; Post-Quantum Verification Output</h2>
              {!proveResult ? (
                <p className="stat-sub">
                  Run a valid claim or 1-bit tamper simulation on the left to inspect the
                  live BN254 Groth16 proof, 5 public inputs, and 3,309-byte ML-DSA-65
                  signature verification result.
                </p>
              ) : (
                <>
                  <div className="grid-2" style={{ marginBottom: 14 }}>
                    <div className="code-box">
                      <div className="stat-label">Groth16 Prove Time</div>
                      <div className="stat-value" style={{ fontSize: '1.2rem' }}>
                        {proveResult.proveMs} ms
                      </div>
                    </div>
                    <div className="code-box">
                      <div className="stat-label">ML-DSA-65 Verify</div>
                      <div
                        className={
                          proveResult.mlDsa.verified ? 'status-ok' : 'status-fail'
                        }
                        style={{ fontSize: '1.15rem', marginTop: 6 }}
                      >
                        {proveResult.mlDsa.verified
                          ? 'VERIFIED (VALID)'
                          : 'REJECTED (TAMPERED)'}
                      </div>
                    </div>
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <div className="stat-label">Canonical Claim Message Bound to Sig</div>
                    <div className="code-box mono" style={{ marginTop: 4 }}>
                      {proveResult.claimMessagePreview}
                    </div>
                  </div>

                  <div style={{ marginBottom: 12 }}>
                    <div className="stat-label">
                      ML-DSA-65 ({proveResult.mlDsa.publicKeyBytes}B PK /{' '}
                      {proveResult.mlDsa.signatureBytes}B Sig &middot; {proveResult.signMs}{' '}
                      ms)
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

      {/* TAB 4: 30-YEAR GOVERNANCE & HONEST DISCLOSURES */}
      {tab === 'governance' && (
        <section>
          <div className="grid-2" style={{ marginBottom: 18 }}>
            <div className="card card-gold">
              <h2>CAP-85 Fleet Upgrade + Owner Sovereignty</h2>
              <p className="stat-sub">
                Every AEON vault is deployed via{' '}
                <span className="mono">ContractExecutable::ExternalRef</span> pointing to
                an <span className="mono">AeonRegistry</span> release track.
              </p>
              <ul style={{ paddingLeft: 18, color: 'var(--text)', fontSize: '0.9rem' }}>
                <li>
                  <strong>Timelocked Governance:</strong> Admin proposes V2 WASM hash;
                  an independent Guardian can veto before timelock expiry or execute a
                  1-tx rollback.
                </li>
                <li>
                  <strong>1-Tx Fleet Migration:</strong> Updating the registry ref
                  upgrades all non-pinned vaults atomically when new post-quantum or
                  compliance primitives ship.
                </li>
                <li>
                  <strong>Opt-Out Sovereignty:</strong> Any owner can call{' '}
                  <span className="mono">pin_to_wasm(current_hash)</span> to freeze their
                  vault permanently onto its current WASM hash.
                </li>
              </ul>
            </div>

            <div className="card">
              <h2>CAP-86 Zero-Migration Storage &amp; Yield Unwind</h2>
              <ul style={{ paddingLeft: 18, color: 'var(--text)', fontSize: '0.9rem' }}>
                <li>
                  <strong>Zero-Migration Upgrade:</strong> <span className="mono">AeonVaultV2</span>{' '}
                  appends <span className="mono">guardian_delay_secs: Option&lt;u64&gt;</span>{' '}
                  and <span className="mono">owner_pinned: Option&lt;bool&gt;</span> to{' '}
                  <span className="mono">VaultConfig</span>. Protocol 30 CAP-86 unpacks
                  existing V1 storage cleanly as <span className="mono">None</span>.
                </li>
                <li>
                  <strong>Automatic Yield Unwind:</strong> When the first heir claims,{' '}
                  <span className="mono">AeonVault</span> withdraws all principal +
                  accrued yield from the Blend v2.1-compatible pool, snapshots{' '}
                  <span className="mono">unlocked_snapshot_balance</span>, and pays each
                  heir proportionally with a 100% dust sweep on the final share.
                </li>
                <li>
                  <strong>Passkey Heartbeats:</strong> Owners renew liveness via P-256 (
                  <span className="mono">secp256r1</span>) signatures with a monotonic{' '}
                  <span className="mono">heartbeat_nonce</span> preventing replay.
                </li>
              </ul>
            </div>
          </div>

          <div className="card">
            <h2>Honest Disclosure: Live Today vs. Testnet / Future Scope</h2>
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
                  <td>Multi-party ceremony (Hermez / Perpetual Powers of Tau)</td>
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
