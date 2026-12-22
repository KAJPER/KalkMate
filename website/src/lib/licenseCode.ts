import { randomInt } from "crypto";

// Generator licencji: 16 znaków z alfabetu BEZ mylacych znakow (bez i, l, o,
// 0, 1 i bez "-+=%") — od 2026-12-09. Stare kody (z "-+=%" i l/1/i) mylily sie
// klientom przy przepisywaniu z kartki; dalej dzialaja (lib/licenseTokens.ts
// toleruje typowe pomylki). Zapis w bazie: male litery bez separatorow; na
// kartce wielkie litery w grupach po 4 (lib/licensePdf.ts formatLicenseForPrint).
// Losowanie z crypto.randomInt (CSPRNG) — kod licencji = dostep do platnej uslugi.
// 31^16 ≈ 7,7e23 kombinacji.
const LICENSE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function generateLicenseCode(): string {
  let out = "";
  for (let i = 0; i < 16; i++) out += LICENSE_ALPHABET[randomInt(LICENSE_ALPHABET.length)];
  return out;
}
