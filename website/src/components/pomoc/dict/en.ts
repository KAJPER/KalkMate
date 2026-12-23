// Słownik strony /pomoc — angielski.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const en: Dict = {
  metaTitle: "Help & User Guide — KalkMate",
  metaDesc:
    "KalkMate calculator user guide: first setup, WiFi configuration, AI mode, troubleshooting and firmware history.",
  navHome: "← Home",
  navPanel: "Panel",
  heroEyebrow: "[ help ] · v3.0",
  heroTitleLine1: "Help &",
  heroTitleAccent: "documentation",
  heroDesc: (v) =>
    `Everything you need to get started: manual, videos, FAQ and how to reach us. Content updated for firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · First setup" },
    { id: "klawiatura", label: "02 · Keyboard navigation" },
    { id: "ai", label: "03 · AI mode" },
    { id: "notatki", label: "04 · Notes & tests" },
    { id: "bateria", label: "05 · Battery & charging" },
    { id: "ota", label: "06 · Updates (OTA)" },
    { id: "problemy", label: "07 · Troubleshooting" },
    { id: "faq", label: "08 · FAQ" },
    { id: "changelog", label: "09 · Firmware changelog" },
    { id: "kontakt", label: "10 · Contact" },
  ],
  s1: {
    eyebrow: "01 · Start", title: "First setup.", accent: "setup",
    videoLabel: "Video: first setup",
    steps: [
      { title: "Charge it", body: "The USB-C port is under the back cover: remove the 2 screws at the top of the back and lift the cover from the top. Connect the included cable to a ≥5V/1A charger. A red LED on the board lights up while charging, and a full charge takes ~2h. Inside, touch nothing but the port." },
      { title: "Turn it on", body: "Slide the “F 5/4 CUT” switch above the MC key to the right. After ~2s you'll see the KalkMate splash screen, then the **calculator screen** (digital display)." },
      { title: "Open the AI menu", body: "On the calculator keypad, type the **unlock code** (default `1111`) — digits only, no operators in between. The screen briefly shows „AI\" and opens the main menu. Only now are Settings and other features available." },
      { title: "Set up WiFi", body: "Settings → WiFi & account → WiFi network → pick a network from the list → enter the password (on-screen keyboard). Required for AI, note sync and OTA updates." },
      { title: "Pair your account", body: "Create an account at kalkmate.pl (confirm your email). On the calculator: Settings → WiFi & account → Device ID + QR — it registers with the server and shows a QR code to scan. Confirm the pairing in the kalkmate.pl panel. Without this, the calculator runs in offline mode." },
    ],
  },
  s2: {
    eyebrow: "02 · Keyboard", title: "Keyboard navigation.", accent: "navigation",
    intro: "The keyboard has 27 keys in a 5×6 layout. In menus/settings you navigate with the **numpad**:",
    note: "In **calculator mode** the digit/operator keys work normally (5 = five, 4 = four, etc.). The numpad only acts as navigation inside menus and settings.",
    videoLabel: "Navigating the AI on-screen keyboard",
    legend: { nav: "NAVIGATION", panic: "PANIC", standard: "STANDARD" },
    keyRows: [
      { key: "8", desc: "Up" },
      { key: "2", desc: "Down" },
      { key: "4", desc: "Left" },
      { key: "6", desc: "Right" },
      { key: "5", desc: "OK / Confirm", accent: true },
      { key: "C/CE", desc: "Back / Cancel" },
      { key: "MU", desc: "PANIC — instantly returns to calculator mode", accent: true },
      { key: "▶", desc: "In calculator mode: backspace" },
    ],
  },
  s3: {
    eyebrow: "03 · AI mode", title: "Solving problems.", accent: "problems",
    intro: "KalkMate sends your problem to AI (Gemini model, via our server) and returns a step-by-step solution. Works for **math, physics, chemistry, biology**.",
    steps: [
      { title: "Enter the AI code", body: "In calculator mode type the 4 digits (default `1111`) with no operation in between. The AI menu opens." },
      { title: "Choose a mode", body: "**Photo** — point the camera at the problem. Live preview on screen (focus indicator on the right), press `5 (OK)` to take the photo and send it to AI.\n\n**Text** — on-screen QWERTY keyboard: 8/4/6/2 = navigate, 5 = pick a character, confirm with the SOLVE button (max. 2000 characters).\n\n**History** — browse previous solutions (offline). The → (right) button opens the question for editing and resubmitting to AI." },
      { title: "Solution detail", body: "In Settings → Problem solving → Solution mode choose:", list: ["**Detailed** — step by step with explanations", "**Calculations** — just the formulas + steps", "**Result** — only the final answer"] },
      { title: "Reading the answer", body: "Use 8 / 2 (up/down) to scroll long answers. C/CE returns to the menu. Every answer is auto-saved to history." },
    ],
  },
  s4: {
    eyebrow: "04 · Storage", title: "Notes & tests.", accent: "tests",
    intro: "KalkMate stores up to **50 notes (60 KB)** and **50 tests (160 KB)** offline — you can read them even without WiFi. You edit them at kalkmate.pl/panel.",
    steps: [
      { title: "Add them on the site", body: "Go to kalkmate.pl/panel → the Notes / Tests tab → add content (up to 4000 characters for a note, 30,000 for a test). LaTeX and markdown supported." },
      { title: "Sync to the calculator", body: "On the calculator: Menu → Notes → click the down arrow (sync). Requires WiFi. Downloads everything from your account." },
      { title: "Read offline", body: "After syncing, they live in the calculator's flash storage — read them anywhere. LaTeX is automatically converted to ASCII on the OLED screen (∞ as a bitmap, fractions as `(a)/(b)`, etc.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Battery", title: "Charging and battery.", accent: "Charging",
    note: "Runtime depends on usage (**WiFi and the camera** use the most power); the battery level in % is shown in Settings → Battery. A shorter screen auto-sleep (e.g. 1–2 minutes) also saves battery — Settings → Display → Auto sleep.",
    body: "**Charging**: the USB-C port is under the back cover. Remove the 2 screws at the top of the back and lift the cover from the top. Any ≥5V/1A charger works (PD not required). The red LED on the board lights up while charging and turns off at 100%. The battery is protected against overcharging (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Capacity (LiPo)" },
      { val: "~2", unit: "h", label: "Full charge" },
      { val: "3.7", unit: "V", label: "Nominal voltage" },
      { val: "USB-C", label: "Charging port" },
    ],
  },
  s6: {
    eyebrow: "06 · Updates", title: "OTA — firmware updates.", accent: "updates",
    step1Title: "Check for updates",
    step1: (v) => `Settings → System → Software update → OK. The calculator asks the server whether there's a newer version than yours (shown as \`v${v}\` etc.).`,
    step2Title: "Install",
    step2: "If there's a new one — it shows the changelog + an Install button. Downloads (~1 MB), flashes the OTA partition, restarts. ~1 minute. Don't unplug power during the update.",
    note: "Updates are **free** and optional. Old firmware keeps working, but new features (e.g. better LaTeX) require the update.",
    versionLabel: "/ CURRENT SERVER VERSION:",
    versionHint: "Check your version in Settings → System → Software update (or Settings → Information → About device)",
  },
  s7: {
    eyebrow: "07 · Issues", title: "Troubleshooting common issues.", accent: "issues",
    problems: [
      { issue: "Screen won't turn on / stays black", fix: "1) Check the “F 5/4 CUT” switch above the MC key (it should be slid to the right). 2) Charge for 30+ minutes — the battery may be fully drained. 3) If the charging LED doesn't light up when you plug in USB-C — the cable/port is damaged." },
      { issue: "WiFi can't find networks / empty list", fix: "Settings → WiFi & account → WiFi network → Scan. If it's empty — the calculator resets its radio automatically before scanning. Try again after 5 seconds. Some 5GHz networks aren't supported (ESP32 = 2.4GHz only)." },
      { issue: "AI Chat: 'AI error 400' or timeout", fix: "1) Check WiFi (Settings → WiFi & account → Account status — should show 'Connected'). 2) Your account needs AI tokens — check and top up your balance in the panel, under the AI tab. 3) Try a shorter problem — limit is ~2000 characters." },
      { issue: "Some keys don't respond", fix: "Settings → Diagnostics → Keyboard test. If the key lights up when pressed — it's working fine (the issue is elsewhere). If it doesn't light up — it's a physical problem (cold solder joint, FFC cable). Contact us through the form." },
      { issue: "Notes/tests won't sync", fix: "1) WiFi must be working. 2) Your account must be paired (Settings → WiFi & account → Account status = 'Connected'). 3) Check kalkmate.pl/panel to make sure they're on your account. 4) If there's too much data (>50 tests or >160 KB total) — the calculator won't download everything." },
      { issue: "MT3608 boost converter buzzes / screen has stripes", fix: "This is a hardware issue with the ceramic (piezoelectric) capacitors. Contact us through the form — we'll replace the board under warranty." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Frequently asked questions.", accent: "questions",
    faqs: POMOC_FAQS.en,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Firmware history.", accent: "history",
    intro: "Every released version. Update via Settings → System → Software update.",
  },
  s10: {
    eyebrow: "10 · Contact", title: "Get in touch.", accent: "touch",
    intro: "I reply within 24h (usually faster). You can also email directly at kontakt@kalkmate.pl.",
    sentTitle: "/ SENT",
    sentBody: "Thanks for your message. I'll get back to you as soon as possible at the email you provided.",
    sentAgain: "Send another →",
    labelName: "Name", labelEmail: "Email", labelSubject: "Subject", labelSubjectOptional: "optional", labelMessage: "Message",
    placeholderName: "Jane Doe", placeholderEmail: "your@email.com", placeholderSubject: "e.g. WiFi issue", placeholderMessage: "Describe the issue or ask your question...",
    errorLabel: "/ ERROR", sending: "Sending...", send: "Send message",
    errSend: "Couldn't send the message", errNetwork: "Network error",
  },
  footerTagline: "AI-powered calculator",
  footerTerms: "Terms of Service",
  footerPrivacy: "Privacy Policy",
  footerCe: "CE Declaration of Conformity",
};
