"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { localeFromPathname } from "@/lib/i18n";

// Poprawny <html lang> renderuje juz serwer (root layout czyta naglowek
// x-kalkmate-lang z src/middleware.ts). Te komponenty pilnuja go po stronie
// klienta: root layout NIE renderuje sie ponownie przy nawigacji klienckiej
// (np. z /en na /de przelacznikiem jezyka), wiec atrybut na <html> zostalby
// z pierwszego zaladowania strony.

// W root layoucie: lang wg prefiksu sciezki (/en -> en, reszta -> pl) po
// kazdej zmianie adresu.
export function HtmlLangFromPath() {
  const pathname = usePathname();
  useEffect(() => {
    document.documentElement.lang = localeFromPathname(pathname);
  }, [pathname]);
  return null;
}

// Jawne nadpisanie na konkretnej stronie (strony /xx i /xx/pomoc, oraz
// /koszyk, gdzie jezyk nie wynika ze sciezki). Efekt dziecka wykonuje sie po
// HtmlLangFromPath (ten stoi w layoucie PRZED {children}), wiec wygrywa.
export default function HtmlLang({ lang }: { lang: string }) {
  useEffect(() => {
    const prev = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = prev;
    };
  }, [lang]);
  return null;
}
