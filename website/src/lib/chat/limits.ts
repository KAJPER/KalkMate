// Limity i komunikaty bledow czatu webowego (/api/chat).

// Obraz <= 2 MB po base64, max 4 obrazy w wiadomosci — za duze ODRZUCAMY
// (413) zamiast obcinac (obciety base64 = uszkodzony obraz w historii).
// Typy inne niz image/* -> 415 (model i tak ich nie widzial).
export const MAX_IMAGE_B64_CHARS = 2 * 1024 * 1024;
export const MAX_IMAGES_PER_MESSAGE = 4;
export const MAX_MESSAGE_CHARS = 10_000;
// Panel (src/app/panel/page.tsx) nadal wysyla cala historie z base64 — stad
// duzy limit calego body; historie dla modelu i tak budujemy z bazy.
export const MAX_BODY_BYTES = 40 * 1024 * 1024;
export const HISTORY_FROM_DB = 20;
export const HISTORY_FROM_BODY = 10;
export const CHAT_MAX_TOKENS = 4096;
export const UPSTREAM_TIMEOUT_MS = 90_000;
// Odpowiedz AI zapisywana w historii jest przycinana do tylu znakow.
export const MAX_STORED_RESPONSE_CHARS = 20_000;
export const UPSTREAM_ERROR_MSG = "Serwis AI chwilowo niedostepny. Sprobuj ponownie za chwile.";
export const DB_ERROR_MSG = "Baza danych chwilowo niedostepna. Sprobuj ponownie za chwile.";
export const IMAGE_PLACEHOLDER = "[obraz]";
