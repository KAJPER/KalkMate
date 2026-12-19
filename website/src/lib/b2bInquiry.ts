// Wspolne dla formularza /dla-szkol (klient) i /api/b2b-inquiry (serwer).
// Bez importow serwerowych — plik trafia tez do bundla przegladarki.

export const B2B_KINDS = ["szkoła", "korepetytor", "szkoła językowa / centrum nauki", "inne"] as const;
export const B2B_MODES = { purchase: "Zakup", rental: "Wynajem", unsure: "Jeszcze nie wiem" } as const;
export type B2bMode = keyof typeof B2B_MODES;

/** NIP: 10 cyfr + suma kontrolna (wagi 6,5,7,2,3,4,5,6,7; mod 11). Zwraca same cyfry albo null. */
export function validNip(raw: string): string | null {
  const d = raw.replace(/^PL/i, "").replace(/[\s-]/g, "");
  if (!/^\d{10}$/.test(d)) return null;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = w.reduce((s, x, i) => s + x * Number(d[i]), 0) % 11;
  return sum !== 10 && sum === Number(d[9]) ? d : null;
}
