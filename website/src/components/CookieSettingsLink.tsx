"use client";

import { openCookieSettings } from "@/components/consent";

// Link w stopce: ponownie otwiera baner zgody na cookies (zmiana / wycofanie zgody).
export default function CookieSettingsLink({ label, className }: { label: string; className?: string }) {
  return (
    <button type="button" onClick={openCookieSettings} className={`${className ?? ""} text-left`}>
      {label}
    </button>
  );
}
