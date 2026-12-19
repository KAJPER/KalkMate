// Maile konta: weryfikacja adresu, reset hasła, rejestracja na istniejący adres,
// zmiana adresu e-mail (potwierdzenie na nowy adres + powiadomienie na stary).

import { C, FONT_MONO, body, ctaButton, escHtml, eyebrowBlock, headline, lead, shell, strongItem, strongName } from "./layout";
import { type EmailLocale } from "./locale";
import { t } from "./translations";

export interface PasswordResetData {
  resetUrl: string;
  expiresMinutes: number;
}
export interface VerificationData {
  verifyUrl: string;
  expiresHours: number;
  customerName?: string;
}


export const expiryBadge = (text: string) =>
  `<strong style="color:${C.ink};font-family:${FONT_MONO};background:${C.signal};padding:2px 6px;border-radius:2px;">${escHtml(text)}</strong>`;

export function linkFallback(locale: EmailLocale, url: string): string {
  return `<p style="margin:24px 0 8px 0;font-family:${FONT_MONO};font-size:10px;letter-spacing:0.15em;text-transform:uppercase;color:${C.paperDim};font-weight:600;">${t(locale, "labelOr")}</p>
    <p style="margin:0;padding:14px;background:${C.signalDark};border:1px solid ${C.cardLine};border-left:3px solid ${C.signal};font-family:${FONT_MONO};font-size:11.5px;color:${C.signal};word-break:break-all;">${escHtml(url)}</p>`;
}

export function verificationEmail(data: VerificationData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Konto · Potwierdzenie e-maila",
    de: "Konto · E-Mail-Bestätigung",
    en: "Account · Email verification",
    cs: "Účet · Ověření e-mailu",
    sk: "Účet · Overenie e-mailu",
    lt: "Paskyra · El. pašto patvirtinimas",
    be: "Акаўнт · Пацвярджэнне e-mail",
    es: "Cuenta · Verificación del correo",
    pt: "Conta · Verificação do e-mail",
    fr: "Compte · Vérification de l’e-mail",
    it: "Account · Verifica e-mail",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Potwierdź e-mail.", "e-mail"],
    de: ["E-Mail bestätigen.", "bestätigen"],
    en: ["Confirm your email.", "email"],
    cs: ["Potvrď e-mail.", "e-mail"],
    sk: ["Potvrď e-mail.", "e-mail"],
    lt: ["Patvirtink el. paštą.", "el. paštą"],
    be: ["Пацвердзі e-mail.", "e-mail"],
    es: ["Confirma tu correo.", "correo"],
    pt: ["Confirma o teu e-mail.", "e-mail"],
    fr: ["Confirme ton e-mail.", "e-mail"],
    it: ["Conferma la tua e-mail.", "e-mail"],
  };
  const greetings: Record<EmailLocale, string> = {
    pl: data.customerName ? `Cześć ${strongName(data.customerName)}!` : "Cześć!",
    de: data.customerName ? `Hallo ${strongName(data.customerName)}!` : "Hallo!",
    en: data.customerName ? `Hi ${strongName(data.customerName)}!` : "Hi!",
    cs: data.customerName ? `Ahoj ${strongName(data.customerName)}!` : "Ahoj!",
    sk: data.customerName ? `Ahoj ${strongName(data.customerName)}!` : "Ahoj!",
    lt: data.customerName ? `Labas, ${strongName(data.customerName)}!` : "Labas!",
    be: data.customerName ? `Прывітанне, ${strongName(data.customerName)}!` : "Прывітанне!",
    es: data.customerName ? `¡Hola, ${strongName(data.customerName)}!` : "¡Hola!",
    pt: data.customerName ? `Olá ${strongName(data.customerName)}!` : "Olá!",
    fr: data.customerName ? `Bonjour ${strongName(data.customerName)} !` : "Bonjour !",
    it: data.customerName ? `Ciao ${strongName(data.customerName)}!` : "Ciao!",
  };
  const exp = `${data.expiresHours} h`;
  const leadTexts: Record<EmailLocale, string> = {
    pl: `${greetings.pl} Dziękujemy za rejestrację w KalkMate. Aby aktywować konto, kliknij przycisk poniżej. Link wygasa za ${expiryBadge(exp)}.`,
    de: `${greetings.de} Danke für deine Registrierung bei KalkMate. Um dein Konto zu aktivieren, klicke auf den Button unten. Der Link läuft in ${expiryBadge(exp)} ab.`,
    en: `${greetings.en} Thank you for signing up to KalkMate. To activate your account, click the button below. The link expires in ${expiryBadge(exp)}.`,
    cs: `${greetings.cs} Děkujeme za registraci v KalkMate. Účet aktivuješ kliknutím na tlačítko níže. Odkaz vyprší za ${expiryBadge(exp)}.`,
    sk: `${greetings.sk} Ďakujeme za registráciu v KalkMate. Účet aktivuješ kliknutím na tlačidlo nižšie. Odkaz vyprší o ${expiryBadge(exp)}.`,
    lt: `${greetings.lt} Ačiū, kad užsiregistravai KalkMate. Paskyrai aktyvuoti spustelėk mygtuką žemiau. Nuoroda galioja ${expiryBadge(exp)}.`,
    be: `${greetings.be} Дзякуй за рэгістрацыю ў KalkMate. Каб актываваць акаўнт, націсні кнопку ніжэй. Спасылка дзейнічае ${expiryBadge(exp)}.`,
    es: `${greetings.es} Gracias por registrarte en KalkMate. Para activar tu cuenta, haz clic en el botón de abajo. El enlace caduca en ${expiryBadge(exp)}.`,
    pt: `${greetings.pt} Obrigado por te registares no KalkMate. Para ativar a tua conta, clica no botão abaixo. O link expira em ${expiryBadge(exp)}.`,
    fr: `${greetings.fr} Merci pour ton inscription sur KalkMate. Pour activer ton compte, clique sur le bouton ci-dessous. Le lien expire dans ${expiryBadge(exp)}.`,
    it: `${greetings.it} Grazie per la registrazione su KalkMate. Per attivare l’account, clicca sul pulsante qui sotto. Il link scade tra ${expiryBadge(exp)}.`,
  };
  const noteTexts: Record<EmailLocale, string> = {
    pl: "Bez potwierdzenia nie zalogujesz się ani nie złożysz zamówienia. Jeśli to nie Ty zakładałeś(-aś) konto, zignoruj tę wiadomość.",
    de: "Ohne Bestätigung kannst du dich weder anmelden noch bestellen. Falls du kein Konto erstellt hast, ignoriere diese E-Mail.",
    en: "Without verification you won't be able to log in or place an order. If you didn't create this account, ignore this email.",
    cs: "Bez potvrzení se nepřihlásíš ani neobjednáš. Pokud sis účet nezakládal(a) ty, tento e-mail ignoruj.",
    sk: "Bez potvrdenia sa neprihlásiš ani neobjednáš. Ak si si účet nezakladal(a) ty, tento e-mail ignoruj.",
    lt: "Be patvirtinimo negalėsi nei prisijungti, nei pateikti užsakymo. Jei paskyros nekūrei tu, šį laišką ignoruok.",
    be: "Без пацвярджэння ты не зможаш увайсці або зрабіць заказ. Калі акаўнт ствараў не ты, проста праігнаруй гэты ліст.",
    es: "Sin la verificación no podrás iniciar sesión ni hacer pedidos. Si no has creado esta cuenta, ignora este correo.",
    pt: "Sem a confirmação não podes iniciar sessão nem fazer encomendas. Se não criaste esta conta, ignora este e-mail.",
    fr: "Sans confirmation, tu ne pourras ni te connecter ni passer commande. Si tu n’as pas créé ce compte, ignore cet e-mail.",
    it: "Senza conferma non potrai accedere né effettuare ordini. Se non hai creato tu questo account, ignora questa e-mail.",
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leadTexts[locale])}

    ${ctaButton(t(locale, "btnVerify"), escHtml(data.verifyUrl))}

    ${linkFallback(locale, data.verifyUrl)}

    ${body(`<span style="color:${C.paperDim};">${noteTexts[locale]}</span>`)}
  `;
  return shell(inner, locale);
}

export function passwordResetEmail(data: PasswordResetData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Konto · Reset hasła",
    de: "Konto · Passwort zurücksetzen",
    en: "Account · Password reset",
    cs: "Účet · Obnovení hesla",
    sk: "Účet · Obnovenie hesla",
    lt: "Paskyra · Slaptažodžio atkūrimas",
    be: "Акаўнт · Скід пароля",
    es: "Cuenta · Restablecer contraseña",
    pt: "Conta · Redefinir palavra-passe",
    fr: "Compte · Réinitialisation du mot de passe",
    it: "Account · Reimpostazione password",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Reset hasła.", "hasła"],
    de: ["Passwort zurücksetzen.", "zurücksetzen"],
    en: ["Password reset.", "reset"],
    cs: ["Obnovení hesla.", "hesla"],
    sk: ["Obnovenie hesla.", "hesla"],
    lt: ["Slaptažodžio atkūrimas.", "atkūrimas"],
    be: ["Скід пароля.", "пароля"],
    es: ["Restablecer contraseña.", "contraseña"],
    pt: ["Redefinir palavra-passe.", "palavra-passe"],
    fr: ["Nouveau mot de passe.", "mot de passe"],
    it: ["Reimposta la password.", "password"],
  };
  const leadTexts: Record<EmailLocale, string> = {
    pl: `Ktoś (mamy nadzieję, że Ty) poprosił o reset hasła do konta KalkMate. Kliknij przycisk poniżej, aby ustawić nowe hasło. Link wygasa za ${expiryBadge(`${data.expiresMinutes} minut`)}.`,
    de: `Jemand (hoffentlich du) hat einen Passwort-Reset für dein KalkMate-Konto angefragt. Klicke auf den Button unten, um ein neues Passwort festzulegen. Der Link läuft in ${expiryBadge(`${data.expiresMinutes} Minuten`)} ab.`,
    en: `Someone (hopefully you) requested a password reset for your KalkMate account. Click the button below to set a new password. The link expires in ${expiryBadge(`${data.expiresMinutes} minutes`)}.`,
    cs: `Někdo (doufáme, že ty) požádal o obnovení hesla k účtu KalkMate. Nové heslo nastavíš kliknutím na tlačítko níže. Odkaz vyprší za ${expiryBadge(`${data.expiresMinutes} minut`)}.`,
    sk: `Niekto (dúfame, že ty) požiadal o obnovenie hesla k účtu KalkMate. Nové heslo nastavíš kliknutím na tlačidlo nižšie. Odkaz vyprší o ${expiryBadge(`${data.expiresMinutes} minút`)}.`,
    lt: `Kažkas (tikimės, kad tu) paprašė atkurti KalkMate paskyros slaptažodį. Naujam slaptažodžiui nustatyti spustelėk mygtuką žemiau. Nuoroda galioja ${expiryBadge(`${data.expiresMinutes} min.`)}.`,
    be: `Хтосьці (спадзяёмся, што ты) запытаў скід пароля для акаўнта KalkMate. Каб задаць новы пароль, націсні кнопку ніжэй. Спасылка дзейнічае ${expiryBadge(`${data.expiresMinutes} хв`)}.`,
    es: `Alguien (esperamos que tú) ha solicitado restablecer la contraseña de tu cuenta de KalkMate. Haz clic en el botón de abajo para crear una nueva. El enlace caduca en ${expiryBadge(`${data.expiresMinutes} minutos`)}.`,
    pt: `Alguém (esperamos que tu) pediu para redefinir a palavra-passe da tua conta KalkMate. Clica no botão abaixo para definir uma nova. O link expira em ${expiryBadge(`${data.expiresMinutes} minutos`)}.`,
    fr: `Quelqu’un (toi, espérons-le) a demandé la réinitialisation du mot de passe de ton compte KalkMate. Clique sur le bouton ci-dessous pour en définir un nouveau. Le lien expire dans ${expiryBadge(`${data.expiresMinutes} minutes`)}.`,
    it: `Qualcuno (speriamo tu) ha richiesto la reimpostazione della password del tuo account KalkMate. Clicca sul pulsante qui sotto per impostarne una nuova. Il link scade tra ${expiryBadge(`${data.expiresMinutes} minuti`)}.`,
  };
  const noteTexts: Record<EmailLocale, string> = {
    pl: "Jeśli to nie Ty wysłałeś(-aś) tę prośbę, zignoruj tę wiadomość — hasło nie zostanie zmienione.",
    de: "Falls du diese Anfrage nicht gestellt hast, ignoriere diese E-Mail. Dein Passwort wird nicht geändert.",
    en: "If you didn't send this request, ignore this email. Your password won't be changed.",
    cs: "Pokud jsi o to nežádal(a) ty, tento e-mail ignoruj — heslo zůstane beze změny.",
    sk: "Ak si o to nežiadal(a) ty, tento e-mail ignoruj — heslo zostane bez zmeny.",
    lt: "Jei to neprašei, šį laišką ignoruok — slaptažodis nebus pakeistas.",
    be: "Калі ты гэтага не запытваў(-ла), праігнаруй ліст — пароль не зменіцца.",
    es: "Si no has hecho esta solicitud, ignora este correo: tu contraseña no cambiará.",
    pt: "Se não fizeste este pedido, ignora este e-mail — a tua palavra-passe não será alterada.",
    fr: "Si tu n’es pas à l’origine de cette demande, ignore cet e-mail : ton mot de passe ne sera pas modifié.",
    it: "Se non hai fatto tu questa richiesta, ignora questa e-mail: la password non verrà modificata.",
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leadTexts[locale])}

    ${ctaButton(t(locale, "btnReset"), escHtml(data.resetUrl))}

    ${linkFallback(locale, data.resetUrl)}

    ${body(`<span style="color:${C.paperDim};">${noteTexts[locale]}</span>`)}
  `;
  return shell(inner, locale);
}

// Rejestracja na adres, który JUŻ ma konto. Konta nie ruszamy (audyt
// 2026-10-16: wcześniej rejestracja ustawiała hasło napastnika na koncie
// Google ofiary) — właściciel dostaje tylko informację, co może zrobić.
export interface AccountExistsData {
  signinUrl: string;
  forgotUrl: string;
}

export function accountExistsEmail(data: AccountExistsData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Konto · Próba rejestracji",
    de: "Konto · Registrierungsversuch",
    en: "Account · Sign-up attempt",
    cs: "Účet · Pokus o registraci",
    sk: "Účet · Pokus o registráciu",
    lt: "Paskyra · Bandymas registruotis",
    be: "Акаўнт · Спроба рэгістрацыі",
    es: "Cuenta · Intento de registro",
    pt: "Conta · Tentativa de registo",
    fr: "Compte · Tentative d’inscription",
    it: "Account · Tentativo di registrazione",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Masz już konto.", "konto"],
    de: ["Du hast schon ein Konto.", "Konto"],
    en: ["You already have an account.", "account"],
    cs: ["Účet už máš.", "Účet"],
    sk: ["Účet už máš.", "Účet"],
    lt: ["Paskyrą jau turi.", "Paskyrą"],
    be: ["У цябе ўжо ёсць акаўнт.", "акаўнт"],
    es: ["Ya tienes una cuenta.", "cuenta"],
    pt: ["Já tens uma conta.", "conta"],
    fr: ["Tu as déjà un compte.", "compte"],
    it: ["Hai già un account.", "account"],
  };
  const forgot = (label: string) =>
    `<a href="${escHtml(data.forgotUrl)}" style="color:${C.signal};text-decoration:underline;font-weight:600;">${label}</a>`;
  const leadTexts: Record<EmailLocale, string> = {
    pl: "Ktoś próbował założyć nowe konto KalkMate na ten adres e-mail. Konto na ten adres już istnieje, więc niczego nie zmieniliśmy.",
    de: "Jemand hat versucht, mit dieser E-Mail-Adresse ein neues KalkMate-Konto zu erstellen. Für diese Adresse gibt es bereits ein Konto, daher haben wir nichts geändert.",
    en: "Someone tried to create a new KalkMate account with this email address. An account with this address already exists, so nothing was changed.",
    cs: "Někdo se pokusil na tuto e-mailovou adresu založit nový účet KalkMate. Účet s touto adresou už existuje, proto jsme nic neměnili.",
    sk: "Niekto sa pokúsil na túto e-mailovú adresu založiť nový účet KalkMate. Účet s touto adresou už existuje, preto sme nič nemenili.",
    lt: "Kažkas bandė šiuo el. pašto adresu sukurti naują KalkMate paskyrą. Paskyra su šiuo adresu jau yra, todėl nieko nekeitėme.",
    be: "Хтосьці паспрабаваў стварыць новы акаўнт KalkMate на гэты адрас e-mail. Акаўнт з гэтым адрасам ужо існуе, таму мы нічога не змянялі.",
    es: "Alguien ha intentado crear una nueva cuenta de KalkMate con esta dirección de correo. Ya existe una cuenta con esta dirección, así que no hemos cambiado nada.",
    pt: "Alguém tentou criar uma nova conta KalkMate com este endereço de e-mail. Já existe uma conta com este endereço, por isso não alterámos nada.",
    fr: "Quelqu’un a tenté de créer un nouveau compte KalkMate avec cette adresse e-mail. Un compte existe déjà avec cette adresse, nous n’avons donc rien modifié.",
    it: "Qualcuno ha provato a creare un nuovo account KalkMate con questo indirizzo e-mail. Esiste già un account con questo indirizzo, quindi non abbiamo modificato nulla.",
  };
  const bodyTexts: Record<EmailLocale, string> = {
    pl: `Jeśli to Ty — zaloguj się przez Google (jeśli tak zakładałeś(-aś) konto) albo ustaw hasło przez ${forgot("reset hasła")}.`,
    de: `Falls du das warst: Melde dich mit Google an (falls du das Konto so erstellt hast) oder setze ein Passwort über ${forgot("Passwort zurücksetzen")}.`,
    en: `If this was you, sign in with Google (if that's how you created the account) or set a password using ${forgot("password reset")}.`,
    cs: `Pokud jsi to byl(a) ty — přihlas se přes Google (pokud sis tak účet zakládal(a)) nebo si nastav heslo přes ${forgot("obnovení hesla")}.`,
    sk: `Ak si to bol(a) ty — prihlás sa cez Google (ak si si tak účet zakladal(a)) alebo si nastav heslo cez ${forgot("obnovenie hesla")}.`,
    lt: `Jei tai buvai tu, prisijunk per Google (jei taip kūrei paskyrą) arba nusistatyk slaptažodį per ${forgot("slaptažodžio atkūrimą")}.`,
    be: `Калі гэта быў(-ла) ты — увайдзі праз Google (калі ты так ствараў(-ла) акаўнт) або задай пароль праз ${forgot("скід пароля")}.`,
    es: `Si has sido tú, inicia sesión con Google (si creaste la cuenta así) o establece una contraseña con ${forgot("restablecer contraseña")}.`,
    pt: `Se foste tu, inicia sessão com o Google (se foi assim que criaste a conta) ou define uma palavra-passe através de ${forgot("redefinir palavra-passe")}.`,
    fr: `Si c’était toi, connecte-toi avec Google (si tu as créé ton compte ainsi) ou définis un mot de passe via ${forgot("la réinitialisation du mot de passe")}.`,
    it: `Se eri tu, accedi con Google (se hai creato l’account così) oppure imposta una password tramite ${forgot("reimpostazione password")}.`,
  };
  const noteTexts: Record<EmailLocale, string> = {
    pl: "Jeśli to nie Ty, zignoruj tę wiadomość — Twoje konto i hasło pozostają bez zmian.",
    de: "Falls du das nicht warst, ignoriere diese E-Mail — dein Konto und Passwort bleiben unverändert.",
    en: "If this wasn't you, ignore this email — your account and password stay unchanged.",
    cs: "Pokud jsi to nebyl(a) ty, tento e-mail ignoruj — tvůj účet i heslo zůstávají beze změny.",
    sk: "Ak si to nebol(a) ty, tento e-mail ignoruj — tvoj účet aj heslo zostávajú bez zmeny.",
    lt: "Jei tai buvai ne tu, šį laišką ignoruok — tavo paskyra ir slaptažodis lieka nepakitę.",
    be: "Калі гэта быў(-ла) не ты, праігнаруй ліст — твой акаўнт і пароль застаюцца без змен.",
    es: "Si no has sido tú, ignora este correo: tu cuenta y tu contraseña siguen igual.",
    pt: "Se não foste tu, ignora este e-mail — a tua conta e a palavra-passe ficam iguais.",
    fr: "Si ce n’était pas toi, ignore cet e-mail : ton compte et ton mot de passe restent inchangés.",
    it: "Se non eri tu, ignora questa e-mail: account e password restano invariati.",
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leadTexts[locale])}
    ${body(bodyTexts[locale])}
    ${ctaButton(t(locale, "btnSignin"), escHtml(data.signinUrl))}
    ${body(`<span style="color:${C.paperDim};">${noteTexts[locale]}</span>`)}
  `;
  return shell(inner, locale);
}

// Zmiana adresu e-mail — link idzie na NOWY adres (potwierdzenie własności).
export interface EmailChangeData {
  verifyUrl: string;
  expiresHours: number;
  newEmail: string;
  customerName?: string;
}

export function emailChangeConfirmEmail(data: EmailChangeData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Konto · Zmiana adresu e-mail",
    de: "Konto · E-Mail-Adresse ändern",
    en: "Account · Email change",
    cs: "Účet · Změna e-mailové adresy",
    sk: "Účet · Zmena e-mailovej adresy",
    lt: "Paskyra · El. pašto adreso keitimas",
    be: "Акаўнт · Змена адраса e-mail",
    es: "Cuenta · Cambio de correo",
    pt: "Conta · Alteração de e-mail",
    fr: "Compte · Changement d’adresse e-mail",
    it: "Account · Modifica e-mail",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Potwierdź nowy adres.", "nowy adres"],
    de: ["Neue Adresse bestätigen.", "Adresse"],
    en: ["Confirm your new address.", "new address"],
    cs: ["Potvrď novou adresu.", "novou adresu"],
    sk: ["Potvrď novú adresu.", "novú adresu"],
    lt: ["Patvirtink naują adresą.", "naują adresą"],
    be: ["Пацвердзі новы адрас.", "новы адрас"],
    es: ["Confirma tu nueva dirección.", "nueva dirección"],
    pt: ["Confirma o novo endereço.", "novo endereço"],
    fr: ["Confirme ta nouvelle adresse.", "nouvelle adresse"],
    it: ["Conferma il nuovo indirizzo.", "nuovo indirizzo"],
  };
  const greetings: Record<EmailLocale, string> = {
    pl: data.customerName ? `Cześć ${strongName(data.customerName)}!` : "Cześć!",
    de: data.customerName ? `Hallo ${strongName(data.customerName)}!` : "Hallo!",
    en: data.customerName ? `Hi ${strongName(data.customerName)}!` : "Hi!",
    cs: data.customerName ? `Ahoj ${strongName(data.customerName)}!` : "Ahoj!",
    sk: data.customerName ? `Ahoj ${strongName(data.customerName)}!` : "Ahoj!",
    lt: data.customerName ? `Labas, ${strongName(data.customerName)}!` : "Labas!",
    be: data.customerName ? `Прывітанне, ${strongName(data.customerName)}!` : "Прывітанне!",
    es: data.customerName ? `¡Hola, ${strongName(data.customerName)}!` : "¡Hola!",
    pt: data.customerName ? `Olá ${strongName(data.customerName)}!` : "Olá!",
    fr: data.customerName ? `Bonjour ${strongName(data.customerName)} !` : "Bonjour !",
    it: data.customerName ? `Ciao ${strongName(data.customerName)}!` : "Ciao!",
  };
  const addr = strongItem(data.newEmail);
  const exp = expiryBadge(`${data.expiresHours} h`);
  const leadTexts: Record<EmailLocale, string> = {
    pl: `${greetings.pl} Poproszono o zmianę adresu e-mail konta KalkMate na ${addr}. Zmiana nastąpi dopiero po kliknięciu przycisku poniżej. Link wygasa za ${exp}.`,
    de: `${greetings.de} Es wurde angefragt, die E-Mail-Adresse deines KalkMate-Kontos auf ${addr} zu ändern. Die Änderung erfolgt erst, wenn du auf den Button unten klickst. Der Link läuft in ${exp} ab.`,
    en: `${greetings.en} A request was made to change your KalkMate account email to ${addr}. The change only happens after you click the button below. The link expires in ${exp}.`,
    cs: `${greetings.cs} Byla podána žádost o změnu e-mailové adresy účtu KalkMate na ${addr}. Změna proběhne až po kliknutí na tlačítko níže. Odkaz vyprší za ${exp}.`,
    sk: `${greetings.sk} Bola podaná žiadosť o zmenu e-mailovej adresy účtu KalkMate na ${addr}. Zmena prebehne až po kliknutí na tlačidlo nižšie. Odkaz vyprší o ${exp}.`,
    lt: `${greetings.lt} Gautas prašymas pakeisti KalkMate paskyros el. pašto adresą į ${addr}. Pakeitimas įsigalios tik spustelėjus mygtuką žemiau. Nuoroda galioja ${exp}.`,
    be: `${greetings.be} Паступіў запыт на змену адраса e-mail акаўнта KalkMate на ${addr}. Змена адбудзецца толькі пасля націску кнопкі ніжэй. Спасылка дзейнічае ${exp}.`,
    es: `${greetings.es} Se ha solicitado cambiar el correo de tu cuenta de KalkMate a ${addr}. El cambio solo se aplicará cuando hagas clic en el botón de abajo. El enlace caduca en ${exp}.`,
    pt: `${greetings.pt} Foi pedida a alteração do e-mail da tua conta KalkMate para ${addr}. A alteração só acontece depois de clicares no botão abaixo. O link expira em ${exp}.`,
    fr: `${greetings.fr} Une demande de changement de l’adresse e-mail de ton compte KalkMate vers ${addr} a été effectuée. Le changement n’aura lieu qu’après un clic sur le bouton ci-dessous. Le lien expire dans ${exp}.`,
    it: `${greetings.it} È stata richiesta la modifica dell’e-mail del tuo account KalkMate in ${addr}. La modifica avverrà solo dopo aver cliccato sul pulsante qui sotto. Il link scade tra ${exp}.`,
  };
  const noteTexts: Record<EmailLocale, string> = {
    pl: "Po potwierdzeniu logujesz się nowym adresem. Jeśli to nie Ty prosiłeś(-aś) o zmianę, zignoruj tę wiadomość — adres pozostanie bez zmian.",
    de: "Nach der Bestätigung meldest du dich mit der neuen Adresse an. Falls du die Änderung nicht angefragt hast, ignoriere diese E-Mail — die Adresse bleibt unverändert.",
    en: "After confirming, you sign in with the new address. If you didn't request this change, ignore this email — the address will stay the same.",
    cs: "Po potvrzení se budeš přihlašovat novou adresou. Pokud jsi o změnu nežádal(a) ty, tento e-mail ignoruj — adresa zůstane stejná.",
    sk: "Po potvrdení sa budeš prihlasovať novou adresou. Ak si o zmenu nežiadal(a) ty, tento e-mail ignoruj — adresa zostane rovnaká.",
    lt: "Patvirtinus prisijungsi nauju adresu. Jei pakeitimo neprašei, šį laišką ignoruok — adresas liks tas pats.",
    be: "Пасля пацвярджэння ты будзеш уваходзіць з новым адрасам. Калі ты не запытваў(-ла) змену, праігнаруй ліст — адрас застанецца ранейшым.",
    es: "Tras confirmarlo, iniciarás sesión con la nueva dirección. Si no has solicitado este cambio, ignora este correo: la dirección seguirá siendo la misma.",
    pt: "Depois de confirmares, passas a iniciar sessão com o novo endereço. Se não pediste esta alteração, ignora este e-mail — o endereço fica igual.",
    fr: "Après confirmation, tu te connecteras avec la nouvelle adresse. Si tu n’as pas demandé ce changement, ignore cet e-mail : l’adresse restera la même.",
    it: "Dopo la conferma accederai con il nuovo indirizzo. Se non hai richiesto tu la modifica, ignora questa e-mail: l’indirizzo resterà invariato.",
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leadTexts[locale])}

    ${ctaButton(t(locale, "btnConfirmChange"), escHtml(data.verifyUrl))}

    ${linkFallback(locale, data.verifyUrl)}

    ${body(`<span style="color:${C.paperDim};">${noteTexts[locale]}</span>`)}
  `;
  return shell(inner, locale);
}

// Powiadomienie na STARY adres przy prośbie o zmianę e-maila — właściciel
// konta dowiaduje się o zmianie, nawet jeśli nie on o nią prosił.
export interface EmailChangeNoticeData {
  newEmailMasked: string; // np. "j***@gmail.com"
  customerName?: string;
}

export function emailChangeNoticeEmail(data: EmailChangeNoticeData, locale: EmailLocale = "pl"): string {
  const eyebrows: Record<EmailLocale, string> = {
    pl: "Konto · Bezpieczeństwo",
    de: "Konto · Sicherheit",
    en: "Account · Security",
    cs: "Účet · Zabezpečení",
    sk: "Účet · Zabezpečenie",
    lt: "Paskyra · Saugumas",
    be: "Акаўнт · Бяспека",
    es: "Cuenta · Seguridad",
    pt: "Conta · Segurança",
    fr: "Compte · Sécurité",
    it: "Account · Sicurezza",
  };
  const headlines: Record<EmailLocale, [string, string]> = {
    pl: ["Prośba o zmianę adresu.", "zmianę adresu"],
    de: ["Adressänderung angefragt.", "Adressänderung"],
    en: ["Email change requested.", "Email change"],
    cs: ["Žádost o změnu adresy.", "změnu adresy"],
    sk: ["Žiadosť o zmenu adresy.", "zmenu adresy"],
    lt: ["Prašymas pakeisti adresą.", "pakeisti adresą"],
    be: ["Запыт на змену адраса.", "змену адраса"],
    es: ["Solicitud de cambio de correo.", "cambio de correo"],
    pt: ["Pedido de alteração de e-mail.", "alteração de e-mail"],
    fr: ["Demande de changement d’adresse.", "changement d’adresse"],
    it: ["Richiesta di modifica e-mail.", "modifica e-mail"],
  };
  const greetings: Record<EmailLocale, string> = {
    pl: data.customerName ? `Cześć ${strongName(data.customerName)}!` : "Cześć!",
    de: data.customerName ? `Hallo ${strongName(data.customerName)}!` : "Hallo!",
    en: data.customerName ? `Hi ${strongName(data.customerName)}!` : "Hi!",
    cs: data.customerName ? `Ahoj ${strongName(data.customerName)}!` : "Ahoj!",
    sk: data.customerName ? `Ahoj ${strongName(data.customerName)}!` : "Ahoj!",
    lt: data.customerName ? `Labas, ${strongName(data.customerName)}!` : "Labas!",
    be: data.customerName ? `Прывітанне, ${strongName(data.customerName)}!` : "Прывітанне!",
    es: data.customerName ? `¡Hola, ${strongName(data.customerName)}!` : "¡Hola!",
    pt: data.customerName ? `Olá ${strongName(data.customerName)}!` : "Olá!",
    fr: data.customerName ? `Bonjour ${strongName(data.customerName)} !` : "Bonjour !",
    it: data.customerName ? `Ciao ${strongName(data.customerName)}!` : "Ciao!",
  };
  const addr = strongItem(data.newEmailMasked);
  const mailLink = `<a href="mailto:kontakt@kalkmate.pl" style="color:${C.signal};text-decoration:underline;font-weight:600;">kontakt@kalkmate.pl</a>`;
  const leadTexts: Record<EmailLocale, string> = {
    pl: `${greetings.pl} W Twoim koncie KalkMate poproszono o zmianę adresu e-mail na ${addr}. Zmiana nastąpi dopiero po potwierdzeniu linkiem wysłanym na nowy adres.`,
    de: `${greetings.de} In deinem KalkMate-Konto wurde eine Änderung der E-Mail-Adresse auf ${addr} angefragt. Sie wird erst wirksam, nachdem der Link an die neue Adresse bestätigt wurde.`,
    en: `${greetings.en} A request was made in your KalkMate account to change the email address to ${addr}. It only takes effect after the link sent to the new address is confirmed.`,
    cs: `${greetings.cs} Ve tvém účtu KalkMate byla podána žádost o změnu e-mailové adresy na ${addr}. Změna proběhne až po potvrzení odkazu zaslaného na novou adresu.`,
    sk: `${greetings.sk} V tvojom účte KalkMate bola podaná žiadosť o zmenu e-mailovej adresy na ${addr}. Zmena prebehne až po potvrdení odkazu zaslaného na novú adresu.`,
    lt: `${greetings.lt} Tavo KalkMate paskyroje gautas prašymas pakeisti el. pašto adresą į ${addr}. Pakeitimas įsigalios tik patvirtinus nuorodą, išsiųstą naujuoju adresu.`,
    be: `${greetings.be} У тваім акаўнце KalkMate паступіў запыт на змену адраса e-mail на ${addr}. Змена адбудзецца толькі пасля пацвярджэння спасылкі, адпраўленай на новы адрас.`,
    es: `${greetings.es} En tu cuenta de KalkMate se ha solicitado cambiar la dirección de correo a ${addr}. El cambio solo se aplicará cuando se confirme el enlace enviado a la nueva dirección.`,
    pt: `${greetings.pt} Foi pedida na tua conta KalkMate a alteração do endereço de e-mail para ${addr}. A alteração só acontece depois de confirmado o link enviado para o novo endereço.`,
    fr: `${greetings.fr} Une demande de changement d’adresse e-mail vers ${addr} a été faite sur ton compte KalkMate. Elle ne prendra effet qu’après confirmation du lien envoyé à la nouvelle adresse.`,
    it: `${greetings.it} Nel tuo account KalkMate è stata richiesta la modifica dell’indirizzo e-mail in ${addr}. La modifica avverrà solo dopo la conferma del link inviato al nuovo indirizzo.`,
  };
  const noteTexts: Record<EmailLocale, string> = {
    pl: `Jeśli to nie Ty — natychmiast zmień hasło w panelu i napisz do nas: ${mailLink}.`,
    de: `Falls du das nicht warst, ändere sofort dein Passwort im Kundenkonto und schreib uns an ${mailLink}.`,
    en: `If this wasn't you, change your password in the panel right away and contact us at ${mailLink}.`,
    cs: `Pokud jsi to nebyl(a) ty, okamžitě si v panelu změň heslo a napiš nám: ${mailLink}.`,
    sk: `Ak si to nebol(a) ty, okamžite si v paneli zmeň heslo a napíš nám: ${mailLink}.`,
    lt: `Jei tai buvai ne tu, iš karto pakeisk slaptažodį skydelyje ir parašyk mums: ${mailLink}.`,
    be: `Калі гэта быў(-ла) не ты, неадкладна змяні пароль у панэлі і напішы нам: ${mailLink}.`,
    es: `Si no has sido tú, cambia ya tu contraseña en el panel y escríbenos a ${mailLink}.`,
    pt: `Se não foste tu, muda já a palavra-passe no painel e escreve-nos para ${mailLink}.`,
    fr: `Si ce n’était pas toi, change immédiatement ton mot de passe dans ton espace et écris-nous à ${mailLink}.`,
    it: `Se non eri tu, cambia subito la password nel pannello e scrivici a ${mailLink}.`,
  };
  const [hl, hlAccent] = headlines[locale];

  const inner = `
    ${eyebrowBlock(eyebrows[locale])}
    ${headline(hl, hlAccent)}
    ${lead(leadTexts[locale])}
    ${body(noteTexts[locale])}
  `;
  return shell(inner, locale);
}
