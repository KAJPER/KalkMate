import { withAuth, type NextRequestWithAuth } from "next-auth/middleware";
import { NextFetchEvent, NextRequest, NextResponse } from "next/server";
// Nazwa cookie z admin-session.ts (Edge-safe) — ta sama stala, ktora
// lib/admin-auth.ts eksportuje jako COOKIE_NAME. Samego admin-auth nie
// importujemy: ciagnie Prisme, ktora nie dziala w middleware (Edge runtime).
import { verifyAdminCookie, ADMIN_COOKIE_NAME } from "@/lib/admin-session";

// Middleware (Edge runtime — bez Prisma/node:crypto). Trzy zadania:
//
// 1. Duplikaty domen (kalkmate.eu, pnlabs.pl + www) -> 301 na https://kalkmate.pl
//    z ta sama sciezka i query. Te domeny serwowaly kopie calej witryny
//    (konkurujace duplikaty w Google — audyt SEO P1-6). Dokladne dopasowanie
//    hosta, wiec kalkmate.pl, www.kalkmate.pl, api.kalkmate.pl, ca.kalkmate.pl,
//    localhost i goly IP serwera NIE sa dotykane. /api/* jest WYLACZONE z tego
//    przekierowania (webhooki platnosci/Didit/InPost i callbacki NextAuth moga
//    byc skonfigurowane na starej domenie; POST po 301 traci body) — poza
//    /api/admin, ktore jak dotad przekierowuje blok ADMIN_HOSTS nizej.
//
// 2. Naglowek x-kalkmate-lang dla root layoutu (src/app/layout.tsx), zeby
//    <html lang> byl poprawny juz w HTML z serwera (/en -> "en" itd.), a nie
//    dopiero po JS (HtmlLang). Dla /admin, /api/admin i /panel nie ustawiamy
//    (layout bierze wtedy domyslne "pl" — jak dotad).
//
// 3. Autoryzacja (dawny jedyny cel middleware, zachowany 1:1): dla /admin
//    i /api/admin sprawdza PODPIS i DATE WYGASNIECIA cookie sesji admina
//    (WebCrypto HMAC), /panel wymaga sesji NextAuth.
//    Odwolanie sesji (wylogowanie z innego urzadzenia) sprawdzaja dodatkowo
//    route'y przez requireAdminAuth() w bazie — patrz lib/admin-auth.ts.
//    Panel admina ma dzialac WYLACZNIE na kalkmate.pl — przekierowanie (nie
//    404), zeby link do konkretnego zamowienia/strony admina zawsze dowiozl
//    tam gdzie trzeba, niezaleznie z ktorej domeny ktos go otworzyl.
const ADMIN_HOSTS = new Set(["kalkmate.pl", "www.kalkmate.pl", "localhost:3000", "127.0.0.1:3000"]);

// Hosty bez wlasnej tresci — wszystko (poza /api/*) na kalkmate.pl.
const DUPLICATE_HOSTS = new Set(["kalkmate.eu", "www.kalkmate.eu", "pnlabs.pl", "www.pnlabs.pl"]);
const CANONICAL_ORIGIN = "https://kalkmate.pl";

// Jezyki z prefiksem w URL (lista jak w lib/i18n.ts, bez "pl" — ten jest bez
// prefiksu). Lokalna kopia, zeby middleware nie ciagnal reszty modulu i18n.
const PREFIXED_LANGS = new Set(["en", "de", "cs", "sk", "lt", "be", "es", "pt", "fr", "it"]);
// Ta sama nazwa w src/app/layout.tsx (nie importujemy stad — layout nie moze
// ciagnac next-auth/middleware do bundla stron).
const LANG_HEADER = "x-kalkmate-lang";

function langFromPath(pathname: string): string {
  const seg = pathname.split("/")[1] || "";
  return PREFIXED_LANGS.has(seg) ? seg : "pl";
}

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

const authMiddleware = withAuth(
  async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    const isAdminPage = pathname.startsWith("/admin") && !pathname.startsWith("/admin/login");
    // /api/admin/visits nie jest juz wyjatkiem (publiczny POST usuniety) —
    // GET wymaga sesji admina jak reszta /api/admin.
    const isAdminApi =
      pathname.startsWith("/api/admin") &&
      !pathname.startsWith("/api/admin/auth");
    // /api/track jest całkowicie publiczne — poza tym blokiem

    if ((pathname.startsWith("/admin") || isAdminApi) && !ADMIN_HOSTS.has(request.headers.get("host") || "")) {
      const target = new URL(request.nextUrl.pathname + request.nextUrl.search, "https://kalkmate.pl");
      return NextResponse.redirect(target);
    }

    if (isAdminPage || isAdminApi) {
      const session = await verifyAdminCookie(
        request.cookies.get(ADMIN_COOKIE_NAME)?.value,
        process.env.ADMIN_SESSION_TOKEN
      );
      if (!session) {
        if (isAdminPage) {
          return NextResponse.redirect(new URL("/admin/login", request.url));
        }
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ req, token }) => {
        const { pathname } = req.nextUrl;

        // Admin routes use separate auth
        if (pathname.startsWith("/admin")) {
          return true;
        }

        // /panel requires NextAuth session
        if (pathname.startsWith("/panel")) {
          return !!token;
        }

        return true;
      },
    },
    pages: {
      signIn: "/auth/signin",
    },
  }
);

export default async function middleware(request: NextRequest, event: NextFetchEvent) {
  const { pathname, search } = request.nextUrl;
  const host = (request.headers.get("host") || "").toLowerCase().split(":")[0];

  // 1. Duplikaty domen -> kalkmate.pl (bez /api/*, patrz komentarz na gorze).
  if (DUPLICATE_HOSTS.has(host) && !under(pathname, "/api")) {
    const target = new URL(pathname + search, CANONICAL_ORIGIN);
    // 301 dla GET/HEAD (sygnal dla wyszukiwarek); 308 dla reszty, zeby
    // ewentualny POST (np. server action ze starej karty) nie zmienil sie w GET.
    const method = request.method.toUpperCase();
    return NextResponse.redirect(target, method === "GET" || method === "HEAD" ? 301 : 308);
  }

  // 3. Trasy z autoryzacja — dokladnie te, ktore obejmowal dawny matcher
  //    ("/admin/:path*", "/api/admin/:path*", "/panel/:path*").
  if (under(pathname, "/admin") || under(pathname, "/api/admin") || under(pathname, "/panel")) {
    return authMiddleware(request as NextRequestWithAuth, event);
  }

  // 2. Jezyk dla <html lang> w root layoucie. Nadpisujemy (set), wiec klient
  //    nie podstawi wlasnej wartosci.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LANG_HEADER, langFromPath(pathname));
  // Sciezka dla banerow promocyjnych (components/SiteBanners.tsx: "tylko strona glowna").
  requestHeaders.set("x-kalkmate-path", pathname);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: [
    // Strony + robots.txt/sitemap.xml/llms.txt (te tez maja przekierowac z .eu).
    // Bez: /api/* (poza /api/admin nizej — webhooki /api/webhooks/* jak dotad
    // NIE przechodza przez middleware), zasobow Next, klatek wideo i plikow
    // binarnych (obrazy/wideo/fonty — po co odpalac middleware setki razy na
    // stronie; ich duplikat na .eu nie jest problemem, bo HTML juz przekierowuje).
    "/((?!api/|_next/static|_next/image|frames/|.*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mov|woff2?|ttf|otf|css|js|map|pdf|bin)$).*)",
    "/api/admin/:path*",
  ],
};
