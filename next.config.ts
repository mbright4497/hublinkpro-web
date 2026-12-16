import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // CRITICAL: these redirects protect the live Meta ad. The HLP Asphalt funnel
  // lives on go.hublinkpro.com — the apex must forward /asphalt to it. Never remove.
  // Admin pages open inside HQ's left panel. Only HQ may frame them.
  async headers() {
    const csp = [{ key: "Content-Security-Policy", value: "frame-ancestors 'self' https://hq.hublinkpro.com" }];
    return [
      { source: "/admin", headers: csp },
      { source: "/admin/:path*", headers: csp },
    ];
  },
  async redirects() {
    return [
      { source: "/asphalt", destination: "https://go.hublinkpro.com/asphalt", permanent: false },
      { source: "/asphalt-page", destination: "https://go.hublinkpro.com/asphalt", permanent: false },
    ];
  },
};

export default nextConfig;
