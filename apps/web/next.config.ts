import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: [
    'snarkjs',
    'ffjavascript',
    'web-worker',
    'circomlibjs',
    '@stellar/stellar-sdk',
    '@noble/post-quantum',
    '@noble/curves',
  ],
  transpilePackages: ['@aeon/sdk'],
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = config.externals || [];
      config.externals.push('snarkjs', 'ffjavascript', 'web-worker', 'circomlibjs');
    }
    return config;
  },
};

export default nextConfig;
