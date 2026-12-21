// Uprawnienia moderatorow panelu admina — WSPOLNE dla serwera (requireAdminAuth)
// i przegladarki (AdminShell: kafelki + blokada stron). Bez importow, zeby
// dalo sie to uzyc wszedzie.
//
// Wlasciciel (logowanie samym kodem z ADMIN_2FA_SECRET) ma dostep do
// wszystkiego. Moderator (lib/admin-moderators.ts) — tylko do wybranych sekcji.
// Prawdziwa ochrona to API (requireAdminAuth sprawdza KAZDE zadanie); ukrycie
// kafelkow/stron w panelu to tylko wygoda.
//
// Nowy endpoint /api/admin/... bez wpisu w API_RULES = moderator NIE ma do
// niego dostepu (domyslnie zakaz) — dopisz go tutaj do wlasciwej sekcji.

export const ADMIN_SECTIONS = [
  { key: "dashboard",  label: "Dashboard",          page: "/admin" },
  { key: "licenses",   label: "Generator Licencji", page: "/admin/licenses" },
  { key: "coupons",    label: "Kupony",             page: "/admin/coupons" },
  { key: "affiliates", label: "Program partnerski", page: "/admin/partnerzy" },
  { key: "reviews",    label: "Opinie klientów",    page: "/admin/opinie" },
  { key: "mailbox",    label: "Poczta",             page: "/admin/mailbox" },
  { key: "assistant",  label: "Asystent AI",        page: "/admin/asystent" },
  { key: "support",    label: "Czat klientów",      page: "/admin/support" },
  { key: "newsletter", label: "Newsletter",         page: "/admin/newsletter" },
  { key: "ai",         label: "OpenRouter AI",      page: "/admin/gemini" },
  { key: "devices",    label: "Urządzenia",         page: "/admin/devices" },
  { key: "rentals",    label: "Wypożyczenia",       page: "/admin/rentals" },
  { key: "fw-update",  label: "Aktualizacje firmware", page: "/admin/aktualizacje" },
  { key: "captures",   label: "Galeria zdjęć",      page: "/admin/captures" },
  { key: "users",      label: "Użytkownicy",        page: "/admin/users" },
  { key: "orders",     label: "Zamówienia",         page: "/admin/orders" },
  { key: "fiscal",     label: "Fiskalizacja",       page: "/admin/fiscal" },
  { key: "inventory",  label: "Magazyn",            page: "/admin/inventory" },
  { key: "labels",     label: "Krajalnica etykiet", page: "/admin/etykiety" },
  { key: "remote",     label: "Zdalna pomoc",       page: "/admin/remote" },
  { key: "backups",    label: "Kopie bazy",         page: "/admin/backups" },
  { key: "analytics",  label: "Analityka",          page: "/admin/analytics" },
] as const;

export type AdminSection = (typeof ADMIN_SECTIONS)[number]["key"];

const SECTION_KEYS = new Set<string>(ADMIN_SECTIONS.map((s) => s.key));

export function isAdminSection(v: unknown): v is AdminSection {
  return typeof v === "string" && SECTION_KEYS.has(v);
}

// Strony tylko dla wlasciciela (zarzadzanie moderatorami).
export const OWNER_ONLY_PAGES = ["/admin/moderators"];

interface ApiRule {
  prefix: string;
  // Sekcje z pelnym dostepem (kazda metoda).
  sections: AdminSection[];
  // Sekcje z dostepem tylko do odczytu (GET) — np. Dashboard pokazuje
  // podsumowania z kilku miejsc, ale niczego tam nie zmienia.
  read?: AdminSection[];
}

// Pierwsza pasujaca (najdluzszy prefiks wyzej) wygrywa.
const API_RULES: ApiRule[] = [
  // Kazdy zalogowany: kim jestem + wylogowanie (owner-only czesci sprawdza sam route).
  { prefix: "/api/admin/me", sections: [...ADMIN_SECTIONS.map((s) => s.key)] },
  { prefix: "/api/admin/auth", sections: [...ADMIN_SECTIONS.map((s) => s.key)] },

  { prefix: "/api/admin/stats", sections: ["dashboard"] },
  { prefix: "/api/admin/gemini-stats", sections: ["dashboard", "ai"] },
  { prefix: "/api/admin/visits", sections: ["analytics"], read: ["dashboard"] },
  { prefix: "/api/admin/stock", sections: ["inventory"], read: ["dashboard"] },
  // Liczba oczekujacych na "Powiadom mnie, gdy bedzie dostepny" (bez adresow).
  { prefix: "/api/admin/stock-notify", sections: ["inventory"], read: ["dashboard"] },
  { prefix: "/api/admin/analytics", sections: ["analytics"], read: ["dashboard"] },
  { prefix: "/api/admin/funnel", sections: ["analytics"], read: ["dashboard"] },
  // Konwersja + "Platnosci i odzyskiwanie" (/conversion/payments) — tylko agregaty.
  { prefix: "/api/admin/conversion", sections: ["analytics"], read: ["dashboard"] },
  { prefix: "/api/admin/clarity", sections: ["analytics"], read: ["dashboard"] },
  // Kopie bazy: moderator widzi tylko liste (status na dashboardzie). Tworzenie i POBIERANIE
  // (pelna baza: dane klientow, sekrety TOTP moderatorow, tokeny urzadzen) — tylko wlasciciel,
  // sprawdzane w samych route'ach (requireOwnerAuth).
  { prefix: "/api/admin/backups", sections: ["backups"], read: ["dashboard"] },
  // Dane osobowe klientow — tylko sekcja "users" (wczesniej czytal je kazdy z dostepem do dashboardu).
  { prefix: "/api/admin/users", sections: ["users"] },

  { prefix: "/api/admin/licenses", sections: ["licenses"] },
  { prefix: "/api/admin/coupons", sections: ["coupons"] },
  { prefix: "/api/admin/gift-cards", sections: ["coupons"] },
  { prefix: "/api/admin/affiliates", sections: ["affiliates"] },
  { prefix: "/api/admin/reviews", sections: ["reviews"] },
  { prefix: "/api/admin/mailbox", sections: ["mailbox"] },
  { prefix: "/api/admin/support", sections: ["support"] },
  { prefix: "/api/admin/assistant", sections: ["assistant"] },
  { prefix: "/api/admin/newsletter", sections: ["newsletter"] },
  { prefix: "/api/admin/openrouter-stats", sections: ["ai"] },
  { prefix: "/api/admin/devices", sections: ["devices"] },
  { prefix: "/api/admin/rentals", sections: ["rentals"] },
  { prefix: "/api/admin/fw-update", sections: ["fw-update"] },
  { prefix: "/api/admin/captures", sections: ["captures"] },
  { prefix: "/api/admin/orders", sections: ["orders"] },
  // Aplikacja admina na iPhone (ios/): rejestracja telefonu do pushy i jego
  // ustawienia — kazdy z dostepem do sekcji, z ktorej sa powiadomienia
  // (lib/adminPush.ts filtruje typy wg sekcji moderatora; route'y operuja
  // tylko na urzadzeniach zalogowanej osoby).
  { prefix: "/api/admin/push", sections: ["dashboard", "orders", "support"] },
  // Ekran glowny aplikacji: sprzedaz, kolejka realizacji, konwersja (agregaty).
  { prefix: "/api/admin/mobile", sections: ["dashboard", "orders"] },
  { prefix: "/api/admin/furgonetka", sections: ["orders"] },
  { prefix: "/api/admin/product-serials", sections: ["orders"] },
  { prefix: "/api/admin/fiscal", sections: ["fiscal"] },
  // Agent fiskalny w aplikacji desktopowej loguje sie sesja admina (lib/fiscal.ts).
  { prefix: "/api/fiscal/agent", sections: ["fiscal"] },
  { prefix: "/api/admin/inventory", sections: ["inventory"] },
  { prefix: "/api/admin/remote", sections: ["remote"] },
];

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

// Czy moderator z danymi sekcjami moze wywolac to API. Nieznana sciezka = nie.
export function moderatorApiAllowed(path: string, method: string, perms: readonly string[]): boolean {
  const rule = API_RULES.find((r) => matchesPrefix(path, r.prefix));
  if (!rule) return false;
  if (rule.sections.some((s) => perms.includes(s))) return true;
  const m = method.toUpperCase();
  return (m === "GET" || m === "HEAD") && !!rule.read?.some((s) => perms.includes(s));
}

// Dodatkowe strony nalezace do istniejacej sekcji (ta sama decyzja o dostepie,
// bez nowego klucza uprawnien dla moderatorow).
const PAGE_ALIASES: { page: string; section: AdminSection }[] = [
  { page: "/admin/pocztamaster", section: "mailbox" },
];

// Sekcja, do ktorej nalezy strona panelu (null = strona spoza listy).
export function sectionForPage(path: string): AdminSection | null {
  const alias = PAGE_ALIASES.find((a) => matchesPrefix(path, a.page));
  if (alias) return alias.section;
  // Najdluzsze dopasowanie — "/admin" pasuje do wszystkiego.
  let best: { key: AdminSection; len: number } | null = null;
  for (const s of ADMIN_SECTIONS) {
    const ok = s.page === "/admin" ? path === "/admin" : matchesPrefix(path, s.page);
    if (ok && (!best || s.page.length > best.len)) best = { key: s.key, len: s.page.length };
  }
  return best?.key ?? null;
}

export function moderatorPageAllowed(path: string, perms: readonly string[]): boolean {
  if (OWNER_ONLY_PAGES.some((p) => matchesPrefix(path, p))) return false;
  const section = sectionForPage(path);
  return !!section && perms.includes(section);
}
