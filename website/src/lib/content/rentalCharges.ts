// Cennik oplat za braki i uszkodzenia przy zwrocie wypozyczonego kalkulatora.
// JEDNO zrodlo dla regulaminu (§ Wypozyczenie), strony /wypozyczenie i panelu
// /admin/rentals (przycisk "Obciaz najemce" — pozycje do wyboru). Bez importow
// serwerowych — mozna uzywac w komponentach klienckich. Kwoty brutto w groszach.
//
// Zmiana cen = zmiana regulaminu: nowe stawki obowiazuja tylko najmy zawarte
// po zmianie (RENTAL_CHARGES_SINCE), starsze rozliczaj wg regulaminu z dnia
// zawarcia najmu.

export interface RentalChargeItem {
  id: string;
  label: string;
  grosze: number;
  /** Jednostka, gdy pozycja liczona jest za sztuke / dzien (np. "szt.", "dzień"). */
  unit?: string;
}

/** Data, od ktorej obowiazuje cennik i obowiazek zwrotu w komplecie (pudelko, instrukcja). */
export const RENTAL_CHARGES_SINCE = "2026-12-09";

/** Cena nowego egzemplarza — gorny limit sumy oplat za braki i uszkodzenia. */
export const RENTAL_CHARGES_CAP_GROSZE = 69900;

export const RENTAL_CHARGE_ITEMS: RentalChargeItem[] = [
  { id: "box", label: "Brak oryginalnego pudełka", grosze: 3000 },
  { id: "manual", label: "Brak instrukcji obsługi", grosze: 1000 },
  { id: "cable", label: "Brak kabla USB-C", grosze: 2500 },
  { id: "screw", label: "Brak śrubki obudowy", grosze: 1000, unit: "szt." },
  { id: "cleaning", label: "Czyszczenie silnie zabrudzonego kalkulatora", grosze: 3000 },
  { id: "opened", label: "Otwarcie obudowy (sprawdzenie i ponowne złożenie)", grosze: 5000 },
  { id: "scratches", label: "Głębokie rysy lub obicia obudowy (wymiana panelu obudowy)", grosze: 8000, unit: "panel" },
  { id: "case", label: "Pęknięta lub złamana obudowa", grosze: 15000 },
  { id: "keyboard", label: "Uszkodzona klawiatura (wymiana membrany)", grosze: 8000 },
  { id: "camera", label: "Uszkodzona kamera", grosze: 12000 },
  { id: "screen", label: "Uszkodzony lub pęknięty ekran", grosze: 25000 },
  { id: "late", label: "Opóźnienie w odesłaniu (od 8. dnia po końcu najmu)", grosze: 1000, unit: "dzień" },
];

export function rentalChargeItem(id: string): RentalChargeItem | undefined {
  return RENTAL_CHARGE_ITEMS.find((i) => i.id === id);
}

/** "30 zł" / "12,50 zł" — bez importow (uzywane tez w regulaminie). */
export function formatChargePln(grosze: number): string {
  return `${(grosze / 100).toFixed(grosze % 100 ? 2 : 0).replace(".", ",")} zł`;
}
