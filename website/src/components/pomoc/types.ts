// Typy słownika strony /pomoc (patrz PomocContent.tsx i ./dict/*).
// Tekst wspiera lekki markup: **pogrubienie** i `kod` (richText() w ./text.tsx);
// "\n\n" w StepT.body = nowy akapit. FAQ (s8.faqs) mieszka w ../pomocFaqData.ts
// — współdzielone z JSON-LD FAQPage emitowanym w serwerowych layoutach /pomoc.

import type { PomocFaq } from "@/components/pomocFaqData";


export type ProblemT = { issue: string; fix: string };
export type StepT = { title: string; body: string; list?: string[] };
export type SectionNav = { id: string; label: string };
export type KeyRowT = { key: string; desc: string; accent?: boolean };
export type StatT = { val: string; unit?: string; label: string };

export type Dict = {
  metaTitle: string;
  metaDesc: string;
  navHome: string;
  navPanel: string;
  heroEyebrow: string;
  heroTitleLine1: string;
  heroTitleAccent: string;
  heroDesc: (v: string) => string;
  sections: SectionNav[];
  s1: { eyebrow: string; title: string; accent: string; steps: StepT[]; videoLabel: string };
  s2: {
    eyebrow: string; title: string; accent: string; intro: string;
    keyRows: KeyRowT[]; note: string; videoLabel: string;
    legend: { nav: string; panic: string; standard: string };
  };
  s3: { eyebrow: string; title: string; accent: string; intro: string; steps: StepT[] };
  s4: { eyebrow: string; title: string; accent: string; intro: string; steps: StepT[] };
  s5: { eyebrow: string; title: string; accent: string; stats: StatT[]; note: string; body: string };
  s6: {
    eyebrow: string; title: string; accent: string;
    step1: (v: string) => string; step1Title: string;
    step2Title: string; step2: string;
    note: string; versionLabel: string; versionHint: string;
  };
  s7: { eyebrow: string; title: string; accent: string; problems: ProblemT[] };
  s8: { eyebrow: string; title: string; accent: string; faqs: PomocFaq[] };
  s9: { eyebrow: string; title: string; accent: string; intro: string };
  s10: {
    eyebrow: string; title: string; accent: string; intro: string;
    sentTitle: string; sentBody: string; sentAgain: string;
    labelName: string; labelEmail: string; labelSubject: string; labelSubjectOptional: string; labelMessage: string;
    placeholderName: string; placeholderEmail: string; placeholderSubject: string; placeholderMessage: string;
    errorLabel: string; sending: string; send: string;
    errSend: string; errNetwork: string;
  };
  footerTagline: string;
  footerTerms: string;
  footerPrivacy: string;
  footerCe: string;
};
