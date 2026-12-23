import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
// Production is served over HTTPS (Caddy). ALLOW_HTTP_PREVIEW=1 at build time drops the HTTPS-only
// headers, for trying a production build on plain http://localhost.
const httpsOnly = !isDev && process.env.ALLOW_HTTP_PREVIEW !== "1";

// Pages' Content-Security-Policy (docs/dr-soad/SECURITY.md A5). Static, as in Next's "Without
// Nonces" guide (node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md): nonces
// would force every page to render dynamically. Inline scripts stay allowed because the App Router's
// RSC payload and our pre-paint theme script are inline; everything else is locked down.
const VIDEO_FRAMES = [
  "https://iframe.mediadelivery.net", // Bunny Stream (recommended, signed)
  "https://iframe.videodelivery.net", // Cloudflare Stream
  "https://*.cloudflarestream.com",
  "https://www.youtube-nocookie.com",
  "https://drive.google.com",
];

const csp = [
  "default-src 'self'",
  // www.youtube.com: the IFrame Player API that tracks a YouTube lesson's watch (lesson page only).
  `script-src 'self' 'unsafe-inline' https://www.youtube.com${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Files come from short-lived signed storage URLs (R2/MinIO), whose host differs per deployment.
  `img-src 'self' blob: data: https:${isDev ? " http:" : ""}`,
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: http://localhost:*" : ""}`,
  `frame-src ${VIDEO_FRAMES.join(" ")}`,
  "media-src 'self' blob: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(httpsOnly ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(httpsOnly ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const nextConfig: NextConfig = {
  output: "standalone",
  // SPEC §16 D1: "courses" are gone from every screen; old links land on the lessons pages.
  async redirects() {
    return [
      { source: "/courses", destination: "/lessons", permanent: false },
      { source: "/courses/:id", destination: "/lessons", permanent: false },
      { source: "/courses/:id/lessons/:lessonId", destination: "/lessons/:lessonId", permanent: false },
      { source: "/admin/courses", destination: "/admin/lessons", permanent: false },
      { source: "/admin/courses/:path*", destination: "/admin/lessons", permanent: false },
      // PHASE-R R6: the Excel import is the third tab of «إضافة طلبة».
      { source: "/admin/students/import", destination: "/admin/students/new?tab=excel", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
