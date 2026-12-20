import PanelApp from "./_components/PanelApp";

// /panel = zakładka "Zamówienia". Pozostałe zakładki: /panel/[tab].
// Stare linki /panel?tab=<id> obsługuje PanelApp (zamienia adres na ścieżkowy).
export default function PanelPage() {
  return <PanelApp initialTab="orders" />;
}
