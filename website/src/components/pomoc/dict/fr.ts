// Słownik strony /pomoc — francuski.

import type { Dict } from "../types";
import { POMOC_FAQS } from "@/components/pomocFaqData";

export const fr: Dict = {
  metaTitle: "Aide et mode d'emploi — KalkMate",
  metaDesc:
    "Mode d'emploi de la calculatrice KalkMate : première mise en route, configuration WiFi, mode IA, dépannage et historique du firmware.",
  navHome: "← Accueil",
  navPanel: "Espace client",
  heroEyebrow: "[ aide ] · v3.0",
  heroTitleLine1: "Aide &",
  heroTitleAccent: "documentation",
  heroDesc: (v) =>
    `Tout ce qu'il vous faut pour démarrer : mode d'emploi, vidéos, FAQ et contact. Contenu mis à jour pour le firmware v${v}.`,
  sections: [
    { id: "start", label: "01 · Première mise en route" },
    { id: "klawiatura", label: "02 · Navigation au clavier" },
    { id: "ai", label: "03 · Mode IA" },
    { id: "notatki", label: "04 · Notes et contrôles" },
    { id: "bateria", label: "05 · Batterie et recharge" },
    { id: "ota", label: "06 · Mises à jour (OTA)" },
    { id: "problemy", label: "07 · Dépannage" },
    { id: "faq", label: "08 · FAQ" },
    { id: "changelog", label: "09 · Changelog du firmware" },
    { id: "kontakt", label: "10 · Contact" },
  ],
  s1: {
    eyebrow: "01 · Démarrage", title: "Première mise en route.", accent: "mise en route",
    videoLabel: "Vidéo : première mise en route",
    steps: [
      { title: "Rechargez-la", body: "Le port USB-C se trouve sous le capot arrière : retirez les 2 vis en haut à l'arrière et soulevez le capot par le haut. Branchez le câble fourni sur un chargeur ≥5V/1A. Pendant la charge, une LED rouge s'allume sur la carte ; une recharge complète prend ~2 h. À l'intérieur, ne touchez que le port." },
      { title: "Allumez-la", body: "Poussez vers la droite le curseur « F 5/4 CUT » au-dessus de la touche MC. Après ~2 s, vous verrez l'écran d'accueil KalkMate, puis l'**écran de la calculatrice** (affichage numérique)." },
      { title: "Ouvrez le menu IA", body: "Sur le clavier de la calculatrice, tapez le **code de déverrouillage** (par défaut `1111`) — uniquement des chiffres, sans opérateur entre eux. L'écran affiche brièvement „AI\" puis ouvre le menu principal. C'est seulement maintenant que Parametres et les autres fonctions sont disponibles." },
      { title: "Configurez le WiFi", body: "Parametres → WiFi et compte → Reseau WiFi → choisissez un réseau dans la liste → saisissez le mot de passe (clavier à l'écran). Nécessaire pour l'IA, la synchronisation des notes et les mises à jour OTA." },
      { title: "Associez votre compte", body: "Créez un compte sur kalkmate.pl (confirmez votre e-mail). Sur la calculatrice : Parametres → WiFi et compte → ID appareil + QR — elle s'enregistre sur le serveur et affiche un QR code à scanner. Confirmez l'association dans l'espace client kalkmate.pl. Sans cela, la calculatrice fonctionne hors ligne." },
    ],
  },
  s2: {
    eyebrow: "02 · Clavier", title: "Navigation avec les touches.", accent: "touches",
    intro: "Le clavier compte 27 touches disposées en 5×6. Dans les menus et réglages, vous naviguez avec le **pavé numérique** :",
    note: "En **mode calculatrice**, les touches de chiffres et d'opérateurs fonctionnent normalement (5 = cinq, 4 = quatre, etc.). Le pavé numérique ne sert à la navigation que dans les menus et réglages.",
    videoLabel: "Navigation sur le clavier à l'écran de l'IA",
    legend: { nav: "NAVIGATION", panic: "PANIC", standard: "STANDARD" },
    keyRows: [
      { key: "8", desc: "Haut" },
      { key: "2", desc: "Bas" },
      { key: "4", desc: "Gauche" },
      { key: "6", desc: "Droite" },
      { key: "5", desc: "OK / Valider", accent: true },
      { key: "C/CE", desc: "Retour / Annuler" },
      { key: "MU", desc: "PANIC — retour immédiat au mode calculatrice", accent: true },
      { key: "▶", desc: "En mode calculatrice : effacement (backspace)" },
    ],
  },
  s3: {
    eyebrow: "03 · Mode IA", title: "Résoudre des exercices.", accent: "exercices",
    intro: "KalkMate envoie votre exercice à l'IA (modèle Gemini via notre serveur) et renvoie la solution étape par étape. Fonctionne pour les **maths, la physique, la chimie et la biologie**.",
    steps: [
      { title: "Saisissez le code IA", body: "En mode calculatrice, tapez les 4 chiffres (par défaut `1111`) sans aucune opération entre eux. Le menu IA s'ouvre." },
      { title: "Choisissez un mode", body: "**[1] Photo camera** — dirigez la caméra vers l'exercice. Aperçu en direct à l'écran (indicateur de netteté à droite), appuyez sur `5 (OK)` pour prendre la photo et l'envoyer à l'IA.\n\n**[2] Saisir texte** — clavier QWERTY à l'écran : 8/4/6/2 = naviguer, 5 = choisir un caractère, validez avec le bouton OK (2000 caractères max.).\n\n**[3] Histor.** — parcourez les solutions précédentes (hors ligne). Le bouton → (droite) ouvre la question pour la modifier et la renvoyer à l'IA." },
      { title: "Niveau de détail", body: "Dans Parametres → Resolution → Mode solution, choisissez :", list: ["**Detaille** — étape par étape avec explications", "**Calculs** — uniquement les formules + étapes", "**Resultat** — uniquement la réponse finale"] },
      { title: "Lire la réponse", body: "Avec 8 / 2 (haut/bas), vous faites défiler les longues réponses. C/CE revient au menu. Chaque réponse est enregistrée automatiquement dans l'historique." },
    ],
  },
  s4: {
    eyebrow: "04 · Mémoire", title: "Notes et contrôles.", accent: "contrôles",
    intro: "KalkMate stocke jusqu'à **50 notes (60 Ko)** et **50 contrôles (160 Ko)** hors ligne — lisibles même sans WiFi. Vous les modifiez sur kalkmate.pl/panel.",
    steps: [
      { title: "Ajoutez-les sur le site", body: "Allez sur kalkmate.pl/panel → onglet Notes / Contrôles → ajoutez le contenu (jusqu'à 4000 caractères par note, 30 000 par contrôle). LaTeX et markdown pris en charge." },
      { title: "Synchronisez la calculatrice", body: "Sur la calculatrice : Notes → cliquez sur la flèche vers le bas (v = sync). WiFi requis. Télécharge tout depuis votre compte." },
      { title: "Lisez hors ligne", body: "Après synchronisation, ils sont stockés dans la mémoire flash de la calculatrice — lisez-les partout. Le LaTeX est converti automatiquement en ASCII sur l'écran OLED (∞ en bitmap, fractions sous la forme `(a)/(b)`, etc.)." },
    ],
  },
  s5: {
    eyebrow: "05 · Batterie", title: "Recharge et batterie.", accent: "Recharge",
    note: "L'autonomie dépend de l'utilisation (le **WiFi et la caméra** consomment le plus) ; le niveau de batterie en % s'affiche dans Parametres → Batterie. Une mise en veille automatique de l'écran plus courte (p. ex. 1–2 minutes) économise aussi la batterie — Parametres → Affichage → Veille auto.",
    body: "**Recharge** : le port USB-C se trouve sous le capot arrière. Retirez les 2 vis en haut à l'arrière et soulevez le capot par le haut. N'importe quel chargeur ≥5V/1A convient (PD non requis). La LED rouge de la carte s'allume pendant la charge et s'éteint à 100 %. La batterie est protégée contre la surcharge (MCP73831 + DW01A).",
    stats: [
      { val: "1250", unit: "mAh", label: "Capacité (LiPo)" },
      { val: "~2", unit: "h", label: "Recharge complète" },
      { val: "3.7", unit: "V", label: "Tension nominale" },
      { val: "USB-C", label: "Connecteur de charge" },
    ],
  },
  s6: {
    eyebrow: "06 · Mises à jour", title: "OTA — mises à jour du firmware.", accent: "mises à jour",
    step1Title: "Vérifiez la disponibilité",
    step1: (v) => `Parametres → Systeme → Mise a jour → OK. La calculatrice demande au serveur s'il existe une version plus récente que la vôtre (affichée sous la forme \`v${v}\`, etc.).`,
    step2Title: "Installez",
    step2: "S'il y en a une nouvelle, elle affiche la liste des changements + un bouton `OK = installer`. Elle télécharge (~1 Mo), flashe la partition OTA et redémarre. ~1 minute. Ne coupez pas l'alimentation pendant la mise à jour.",
    note: "Les mises à jour sont **gratuites** et facultatives. L'ancien firmware continue de fonctionner, mais les nouvelles fonctions (p. ex. un meilleur LaTeX) nécessitent la mise à jour.",
    versionLabel: "/ VERSION ACTUELLE DU SERVEUR :",
    versionHint: "Vérifiez votre version dans Parametres → Systeme → Mise a jour (ou Parametres → Informations → Infos appareil).",
  },
  s7: {
    eyebrow: "07 · Problèmes", title: "Résoudre les problèmes courants.", accent: "problèmes",
    problems: [
      { issue: "L'écran ne s'allume pas / reste noir", fix: "1) Vérifiez le curseur « F 5/4 CUT » au-dessus de la touche MC (il doit être poussé vers la droite). 2) Rechargez 30+ minutes — la batterie est peut-être complètement vide. 3) Si la LED de charge ne s'allume pas en branchant l'USB-C — le câble/port est endommagé." },
      { issue: "Le WiFi ne trouve aucun réseau / liste vide", fix: "Parametres → WiFi et compte → Reseau WiFi → OK Scanner. Si elle reste vide — la calculatrice réinitialise automatiquement la radio avant le scan. Réessayez après 5 secondes. Les réseaux 5 GHz ne sont pas pris en charge (ESP32 = 2,4 GHz uniquement)." },
      { issue: "AI Chat : 'AI error 400' ou délai dépassé", fix: "1) Vérifiez le WiFi (Parametres → WiFi et compte → Etat du compte — doit afficher 'Statut: LIE'). 2) Le compte doit disposer de tokens IA — consultez et rechargez le solde dans l'espace client, onglet AI. 3) Essayez un exercice plus court — limite d'environ 2000 caractères." },
      { issue: "Certaines touches ne répondent pas", fix: "Parametres → Diagnostic → Test clavier. Si la touche s'allume quand vous appuyez — elle fonctionne (le problème est ailleurs). Sinon — c'est un défaut physique (soudure froide, câble FFC). Écrivez-nous via le formulaire." },
      { issue: "Les notes/contrôles ne se synchronisent pas", fix: "1) Le WiFi doit fonctionner. 2) Le compte doit être associé (Parametres → WiFi et compte → Etat du compte = 'Statut: LIE'). 3) Vérifiez sur kalkmate.pl/panel qu'ils sont bien sur votre compte. 4) S'il y a trop de données (>50 contrôles ou >160 Ko au total) — la calculatrice ne téléchargera pas tout." },
      { issue: "Le convertisseur MT3608 bourdonne / l'écran présente des bandes", fix: "Il s'agit d'un problème matériel lié aux condensateurs céramiques (piézoélectriques). Contactez-nous via le formulaire — nous remplacerons la carte sous garantie." },
    ],
  },
  s8: {
    eyebrow: "08 · FAQ", title: "Questions fréquentes.", accent: "fréquentes",
    faqs: POMOC_FAQS.fr,
  },
  s9: {
    eyebrow: "09 · Changelog", title: "Historique du firmware.", accent: "firmware",
    intro: "Toutes les versions publiées. Mise à jour via Parametres → Systeme → Mise a jour.",
  },
  s10: {
    eyebrow: "10 · Contact", title: "Écrivez-nous.", accent: "Écrivez-nous",
    intro: "Je réponds sous 24 h (souvent plus vite). Vous pouvez aussi écrire directement à kontakt@kalkmate.pl — en anglais si vous préférez.",
    sentTitle: "/ ENVOYÉ",
    sentBody: "Merci pour votre message. Je vous répondrai au plus vite à l'adresse e-mail indiquée.",
    sentAgain: "Envoyer un autre message →",
    labelName: "Nom", labelEmail: "E-mail", labelSubject: "Objet", labelSubjectOptional: "facultatif", labelMessage: "Message",
    placeholderName: "Léa Martin", placeholderEmail: "votre@email.fr", placeholderSubject: "p. ex. Problème de WiFi", placeholderMessage: "Décrivez le problème ou posez votre question...",
    errorLabel: "/ ERREUR", sending: "Envoi en cours...", send: "Envoyer le message",
    errSend: "Impossible d'envoyer le message", errNetwork: "Erreur réseau",
  },
  footerTagline: "Calculatrice avec IA",
  footerTerms: "Conditions générales de vente",
  footerPrivacy: "Politique de confidentialité",
  footerCe: "Déclaration UE de conformité (CE)",
};
