import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminAuth } from "@/lib/admin-auth";
import { randomInt } from "crypto";
import { LICENSE_TOKENS } from "@/lib/tokenGrants";

// Generator licencji: 16 znaków z alfabetu BEZ mylacych znakow (bez i, l, o,
// 0, 1 i bez "-+=%") — od 2026-12-09. Stare kody (z "-+=%" i l/1/i) mylily sie
// klientom przy przepisywaniu z kartki; dalej dzialaja (lib/licenseTokens.ts
// toleruje typowe pomylki). Zapis w bazie: male litery bez separatorow; na
// kartce wielkie litery w grupach po 4 (lib/licensePdf.ts formatLicenseForPrint).
// Losowanie z crypto.randomInt (CSPRNG) — kod licencji = dostep do platnej uslugi.
// 31^16 ≈ 7,7e23 kombinacji.
const LICENSE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
function generateLicenseCode(): string {
  let out = "";
  for (let i = 0; i < 16; i++) out += LICENSE_ALPHABET[randomInt(LICENSE_ALPHABET.length)];
  return out;
}

export async function POST(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    // Model tokenowy (2026-10): licencja = jednorazowe LICENSE_TOKENS, bez
    // czasu waznosci (durationDays z body ignorowane; kolumna zostaje z
    // domyslna wartoscia, nic jej juz nie czyta).
    const { count = 1, description } = await req.json();

    // Walidacja
    if (count < 1 || count > 100) {
      return NextResponse.json(
        { error: "Count must be between 1 and 100" },
        { status: 400 }
      );
    }

    const codes: string[] = [];
    const createdLicenses = [];

    // Generuj licencje
    for (let i = 0; i < count; i++) {
      let code = generateLicenseCode();

      // Sprawdź czy kod już istnieje (bardzo mało prawdopodobne)
      let exists = await prisma.license.findUnique({
        where: { code },
      });

      while (exists) {
        code = generateLicenseCode();
        exists = await prisma.license.findUnique({
          where: { code },
        });
      }

      const license = await prisma.license.create({
        data: {
          id: require("crypto").randomUUID(),
          code,
          description: description || `Generated ${new Date().toISOString()}`,
        },
      });

      codes.push(code);
      createdLicenses.push(license);
    }

    return NextResponse.json({
      success: true,
      codes,
      count: codes.length,
      tokenValue: LICENSE_TOKENS,
      details: createdLicenses.map(({ durationDays: _legacyDays, ...l }) => ({ ...l, tokenValue: LICENSE_TOKENS })),
    });
  } catch (error) {
    console.error("License generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate licenses" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const authErr = await requireAdminAuth(req); if (authErr) return authErr;
  try {
    const { searchParams } = new URL(req.url);
    const limit = parseInt(searchParams.get("limit") || "50");
    const showUsed = searchParams.get("showUsed") === "true";

    const licenses = await prisma.license.findMany({
      where: showUsed ? {} : { isUsed: false },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return NextResponse.json({
      codes: licenses.map(({ durationDays: _legacyDays, ...l }) => ({ ...l, tokenValue: LICENSE_TOKENS })),
      count: licenses.length,
    });
  } catch (error) {
    console.error("Licenses fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch licenses" },
      { status: 500 }
    );
  }
}
