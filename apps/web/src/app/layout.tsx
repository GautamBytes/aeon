import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AEON | Stellar inheritance rehearsal',
  description: 'Create a Stellar Testnet vault and recover a share with a private card.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
