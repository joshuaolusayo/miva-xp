import type { NextConfig } from 'next';

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:4001';

const nextConfig: NextConfig = {
  async rewrites() {
    // Proxy same-origin /api/v1/* to the NestJS backend so the browser only
    // ever talks to this app's origin (cookies stay first-party — see
    // AuthController's refresh-token cookie, path-scoped to /api/v1/auth).
    return [{ source: '/api/v1/:path*', destination: `${BACKEND_URL}/api/v1/:path*` }];
  },
};

export default nextConfig;
