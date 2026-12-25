import type { NextConfig } from "next";

// Next.js puts its page data in inline scripts, and these pages are built ahead of time, so
// there is no per-request nonce to allow them by. Scripts from other sites and eval stay blocked.
const scriptSources = ["'self'", "'unsafe-inline'"];
if (process.env.NODE_ENV === "development") scriptSources.push("'unsafe-eval'"); // React's dev tools
if (process.env.VERCEL_ENV === "preview") scriptSources.push("https://vercel.live"); // Vercel's preview toolbar

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'",
      `script-src ${scriptSources.join(" ")}`,
    ].join("; "),
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
