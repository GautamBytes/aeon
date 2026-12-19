import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AEON — Post-Quantum Living Trust & ZK-Sealed Digital Estate Vault',
  description:
    'Stellar Protocol 30 (Bell) Living Trust with native CAP-87 ML-DSA-65 Quantum Heir Seals, BN254 Groth16 hidden beneficiary splits, CAP-85/86 30-year fleet upgrades, and Blend v2.1 auto-unwind yield.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
