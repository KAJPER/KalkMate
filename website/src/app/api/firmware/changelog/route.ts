import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { firmwareDir } from "@/lib/firmwareChannels";

// GET /api/firmware/changelog  (PUBLICZNY — zasila stronę /pomoc)
//
// Single source of truth: firmware-private/releases.json — plik karmiony przez
// deploy.ps1 przy kazdym wydaniu (wersja + data + notes wpisane w deployu).
// Zwraca pelna historie wersji + najnowsza. Dzieki temu /pomoc nie ma juz
// zahardkodowanej listy ani numeru wersji.
//
// Beta: wpis w releases.json z polem "beta": true ({"v":"2.2.0","date":"…",
// "notes":"…","beta":true}) jest pomijany (i nie liczy sie jako "latest").

// Czytamy plik przy kazdym zadaniu (po deployu od razu aktualny).
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const raw = await readFile(path.join(firmwareDir(), "releases.json"), "utf-8");
    const data = JSON.parse(raw);
    const all: { v?: string; beta?: boolean }[] = Array.isArray(data?.releases) ? data.releases : [];
    // Wydania beta (wpis z "beta": true) nie sa publiczne — /pomoc pokazuje
    // tylko stabilne, a "latest" nigdy nie wskazuje bety.
    const betaVersions = new Set(all.filter((r) => r?.beta === true).map((r) => r?.v));
    const releases = all.filter((r) => r?.beta !== true);
    const latest =
      (data?.latest && !betaVersions.has(data.latest) ? data.latest : "") ||
      (releases.length > 0 ? releases[0].v : process.env.FIRMWARE_LATEST_VERSION || "");
    return NextResponse.json(
      { ok: true, latest, releases },
      { headers: { "Cache-Control": "public, max-age=60" } }
    );
  } catch {
    // Fallback gdy releases.json brak/uszkodzony — przynajmniej najnowsza z env,
    // zeby strona pokazala aktualna wersje nawet bez pliku historii.
    const latest = process.env.FIRMWARE_LATEST_VERSION || "";
    const notes = process.env.FIRMWARE_LATEST_NOTES || "";
    return NextResponse.json({
      ok: true,
      latest,
      releases: latest ? [{ v: latest, date: "", notes }] : [],
    });
  }
}
