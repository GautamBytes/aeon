import type { Metadata } from 'next';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/dm-sans';
import '@fontsource/caveat/latin-700.css';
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
