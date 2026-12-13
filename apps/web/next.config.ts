import type { NextConfig } from 'next';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const parsedApiUrl = new URL(apiUrl);
const buildDirectory = process.env.NEXT_BUILD_DIR ?? '.next';
if (!/^\.next(?:-[a-z0-9-]+)?$/.test(buildDirectory))
  throw new Error('NEXT_BUILD_DIR must be a local .next directory.');
if (
  !['http:', 'https:'].includes(parsedApiUrl.protocol) ||
  parsedApiUrl.username ||
  parsedApiUrl.password
) {
  throw new Error('API_INTERNAL_URL must be an HTTP(S) origin without credentials');
}

const nextConfig: NextConfig = {
  distDir: buildDirectory,
  poweredByHeader: false,
  experimental: { agentUpgrade: 'security' },
  transpilePackages: ['@tixflow/shared'],
  async headers() {
    return ['/login', '/register', '/profile'].map((source) => ({
      source,
      headers: [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' }],
    }));
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${parsedApiUrl.origin}/api/v1/:path*` }];
  },
};

export default nextConfig;
