import { notFound } from "next/navigation";
import PanelApp from "../_components/PanelApp";
import { PANEL_SLUGS, tabFromSlug } from "../_lib/constants";

// /panel/czat, /panel/ai, /panel/kalkulator, … — ten sam panel co /panel,
// tylko z inną zakładką startową. Przełączanie zakładek w panelu to
// history.pushState (bez przeładowania i bez remontu PanelApp).

export function generateStaticParams() {
  return PANEL_SLUGS.map((tab) => ({ tab }));
}

// Inne slugi (w tym "orders"/"zamowienia" — te są pod /panel) → 404.
export const dynamicParams = false;

export default async function PanelTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab: slug } = await params;
  const tab = tabFromSlug(slug);
  if (!tab || tab === "orders") notFound();
  return <PanelApp initialTab={tab} />;
}
