import type { Locale } from "@/lib/i18n";

// Komunikat blokady zmiany konta kalkulatora (lib/deviceSwitch.ts) — wspolny
// dla API (po polsku), panelu i /claim (11 jezykow). Bez zaleznosci serwerowych.

export const DEVICE_SWITCH_LOCKED = "device_switch_locked";

const TEXT: Record<Locale, { loc: string; msg: (when: string) => string }> = {
  pl: { loc: "pl-PL", msg: (w) => `Ten kalkulator był niedawno przenoszony między kontami. Do innego konta możesz go przypisać od ${w}. Kupiłeś go z drugiej ręki albo dostałeś w prezencie? Napisz na kontakt@kalkmate.pl — pomożemy wcześniej.` },
  en: { loc: "en-GB", msg: (w) => `This calculator was recently moved between accounts. It can be paired with a different account from ${w}. Bought it second-hand or got it as a gift? Write to kontakt@kalkmate.pl and we will help sooner.` },
  de: { loc: "de-DE", msg: (w) => `Dieser Taschenrechner wurde kürzlich auf ein anderes Konto übertragen. Mit einem anderen Konto lässt er sich ab ${w} koppeln. Gebraucht gekauft oder geschenkt bekommen? Schreib an kontakt@kalkmate.pl — wir helfen dir schneller.` },
  cs: { loc: "cs-CZ", msg: (w) => `Tato kalkulačka byla nedávno převedena mezi účty. S jiným účtem ji lze spárovat od ${w}. Koupil(a) jsi ji z druhé ruky nebo dostal(a) jako dárek? Napiš na kontakt@kalkmate.pl — pomůžeme dřív.` },
  sk: { loc: "sk-SK", msg: (w) => `Táto kalkulačka bola nedávno presunutá medzi účtami. S iným účtom ju možno spárovať od ${w}. Kúpil(a) si ju z druhej ruky alebo dostal(a) ako darček? Napíš na kontakt@kalkmate.pl — pomôžeme skôr.` },
  lt: { loc: "lt-LT", msg: (w) => `Šis skaičiuotuvas neseniai buvo perkeltas iš vienos paskyros į kitą. Su kita paskyra jį galima susieti nuo ${w}. Pirkote naudotą arba gavote dovanų? Parašykite kontakt@kalkmate.pl — padėsime greičiau.` },
  be: { loc: "be-BY", msg: (w) => `Гэты калькулятар нядаўна пераносілі паміж акаўнтамі. Да іншага акаўнта яго можна прывязаць з ${w}. Купілі з другіх рук або атрымалі ў падарунак? Напішыце на kontakt@kalkmate.pl — дапаможам раней.` },
  es: { loc: "es-ES", msg: (w) => `Esta calculadora se ha cambiado de cuenta hace poco. Podrás vincularla a otra cuenta a partir del ${w}. ¿La has comprado de segunda mano o te la han regalado? Escribe a kontakt@kalkmate.pl y te ayudaremos antes.` },
  pt: { loc: "pt-PT", msg: (w) => `Esta calculadora mudou de conta recentemente. Pode ser emparelhada com outra conta a partir de ${w}. Compraste-a em segunda mão ou recebeste-a de presente? Escreve para kontakt@kalkmate.pl e ajudamos-te mais cedo.` },
  fr: { loc: "fr-FR", msg: (w) => `Cette calculatrice a récemment changé de compte. Elle pourra être associée à un autre compte à partir du ${w}. Achetée d’occasion ou reçue en cadeau ? Écris à kontakt@kalkmate.pl, nous t’aiderons plus tôt.` },
  it: { loc: "it-IT", msg: (w) => `Questa calcolatrice ha cambiato account di recente. Potrà essere abbinata a un altro account dal ${w}. L’hai comprata usata o ricevuta in regalo? Scrivi a kontakt@kalkmate.pl e ti aiuteremo prima.` },
};

/** `timeZone` puste = strefa przegladarki (serwer podaje Europe/Warsaw). */
export function deviceSwitchLockedText(lang: Locale, untilIso: string, timeZone?: string): string {
  const t = TEXT[lang];
  // W gore do pelnej minuty — o podanej godzinie parowanie juz dziala.
  const at = new Date(Math.ceil(new Date(untilIso).getTime() / 60_000) * 60_000);
  return t.msg(at.toLocaleString(t.loc, {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone,
  }));
}
