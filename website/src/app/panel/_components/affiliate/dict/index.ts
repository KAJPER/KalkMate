// Slowniki tlumaczen zakladki "Program partnerski" (po jednym pliku na jezyk).
import type { Locale } from "@/lib/i18n";
import type { Dict } from "./types";
import { pl } from "./pl";
import { en } from "./en";
import { de } from "./de";
import { cs } from "./cs";
import { sk } from "./sk";
import { lt } from "./lt";
import { be } from "./be";
import { es } from "./es";
import { pt } from "./pt";
import { fr } from "./fr";
import { it } from "./it";

export type { Dict } from "./types";

export const DICT: Record<Locale, Dict> = { pl, en, de, cs, sk, lt, be, es, pt, fr, it };
