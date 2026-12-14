import type { NextConfig } from "next";

// 'unsafe-eval' tylko w dev (React Refresh / HMR Next.js go wymaga). W produkcji
// nic z naszego stosu go nie potrzebuje (Stripe.js, KaTeX, framer-motion,
// geowidget InPost). 'unsafe-inline' zostaje — Next bez nonce wstrzykuje
// inline skrypty hydracji, a JSON-LD jest inline.
const isDev = process.env.NODE_ENV !== "production";

const scriptSrc = [
  "'self'",
  "'unsafe-inline'",
  ...(isDev ? ["'unsafe-eval'"] : []),
  "https://js.stripe.com",
  "https://apm.przelewy24.pl",
  "https://geowidget.inpost.pl",
  "https://www.clarity.ms",
  "https://*.clarity.ms",
  // Google Customer Reviews (opt-in po zakupie, BuyNow) — platform.js + gapi.
  "https://apis.google.com",
].join(" ");

const securityHeaders = [
  { key: "X-Content-Type-Options",  value: "nosniff" },
  { key: "X-Frame-Options",         value: "DENY" },
  { key: "X-XSS-Protection",        value: "1; mode=block" },
  { key: "Referrer-Policy",         value: "strict-origin-when-cross-origin" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline' https://geowidget.inpost.pl",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://geowidget.inpost.pl",
      "connect-src 'self' https://api.stripe.com https://openrouter.ai https://secure.przelewy24.pl https://sandbox.przelewy24.pl https://geowidget.inpost.pl https://api.inpost.pl https://www.clarity.ms https://*.clarity.ms",
      // www.google.com / apis.google.com — iframe opt-inu Google Customer Reviews.
      "frame-src https://js.stripe.com https://hooks.stripe.com https://secure.przelewy24.pl https://sandbox.przelewy24.pl https://geowidget.inpost.pl https://*.inpost.pl https://www.google.com https://apis.google.com",
      "form-action 'self' https://secure.przelewy24.pl https://sandbox.przelewy24.pl",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Bez naglowka "X-Powered-By: Next.js" (zbedna informacja o stosie).
  poweredByHeader: false,
  // NIE wlaczac experimental.inlineCss — sprawdzone na produkcji 2026-10-27:
  // Lighthouse mobile 0.83 -> 0.79 (LCP 4.0 -> 4.4 s, wiekszy HTML), a
  // "render delay" H1 ~2.3 s zostal (to klatkowanie headless Chrome co ~1 s,
  // odtwarzalne na pustej stronie z 1 arkuszem CSS — nie nasz CSS).
  images: {
    formats: ["image/webp", "image/avif"],
    deviceSizes: [640, 828, 1200, 1920, 2048],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    qualities: [60, 75, 90, 92],
    minimumCacheTTL: 60 * 60 * 24 * 365,
  },
  // GSC (Indeksowanie stron, 2026-10-28): "Nie znaleziono (404)" — stare/obce
  // adresy, ktore Google zna (np. /en/calculators/187-AI-calculator.html mial
  // wyswietlenia w wynikach). 301 na wlasciwa strone zamiast 404.
  async redirects() {
    return [
      { source: "/en/calculators/:path*", destination: "/en", permanent: true },
      { source: "/calculators/:path*", destination: "/en", permanent: true },
      { source: "/index.html", destination: "/", permanent: true },
      { source: "/pl", destination: "/", permanent: true },
      { source: "/pl/:path*", destination: "/:path*", permanent: true },
      // Black Friday 2026 zakonczony — strona usunieta (stare linki z reklam/maili).
      { source: "/black-friday", destination: "/", statusCode: 301 },
    ];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // Zalaczniki maili z IMAP (tresc od obcych nadawcow) — sandbox bez skryptow.
      // Musi byc PO regule globalnej: przy tym samym kluczu wygrywa ostatnia,
      // a naglowek ustawiony w samym route jest przez next.config nadpisywany.
      {
        source: "/api/admin/mailbox/:uid/attachment/:index",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
          },
        ],
      },
      // Jezyk wersji /xx podajemy tez naglowkiem (obok <html lang> z serwera,
      // patrz middleware.ts + app/layout.tsx) — Bing/Yandex biora go pod uwage
      // przy przypisaniu strony do jezyka.
      // Cache-Control HTML NIE jest tu ustawiany: "private, no-cache, no-store"
      // na stronach publicznych pochodzi z renderowania dynamicznego (headers()
      // w generateMetadata/layoucie, zapytania do bazy), a Next i tak nadpisuje
      // Cache-Control stron ustawiony w next.config.
      ...["en", "de", "cs", "sk", "lt", "be", "es", "pt", "fr", "it"].flatMap((l) => [
        { source: `/${l}`, headers: [{ key: "Content-Language", value: l }] },
        { source: `/${l}/:path*`, headers: [{ key: "Content-Language", value: l }] },
      ]),
      { source: "/", headers: [{ key: "Content-Language", value: "pl" }] },
      { source: "/pomoc", headers: [{ key: "Content-Language", value: "pl" }] },
      {
        source: "/frames/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};

export default nextConfig;
