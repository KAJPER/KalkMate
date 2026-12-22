import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie angielskie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Privacy Policy: GDPR and cookies | KalkMate",
  metaDescription:
    "How KalkMate protects your data: what we collect and why, how long we keep it, cookie-free statistics, Microsoft Clarity, the newsletter, the AI chat and your rights under the GDPR.",
  badge: "GDPR · compliant with EU 2016/679",
  dateLabel: "Updated · 2026-12-22",
  eyebrow: "[ privacy ] · 14 sections",
  h1: "Privacy",
  h1Accent: "Policy",
  intro: "What data we collect, why we process it, who has access to it and how you can exercise your rights. In accordance with the GDPR.",
  bindingNote: (
    <>
      This is a translation provided for convenience. The legally binding version is the Polish one — in case
      of any discrepancy, the <A href="/polityka-prywatnosci">Polish version</A> prevails.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "General provisions", title: "General", accent: "provisions",
      body: (
        <>
          <P>
            This Privacy Policy sets out the rules for the processing and protection of the personal data
            of Users of the KalkMate.pl service (hereinafter: the “Service”), including the online store, the customer
            panel, the chat assistant, the blog and the services available from the KalkMate calculator
            (together: the “Services”).
          </P>
          <Gap>
            <P>
              The Controller attaches particular importance to respecting Users’ privacy
              and the security of their personal data. Personal data are processed in accordance with
              Regulation (EU) 2016/679 of the European Parliament and of the Council of 27 April 2016
              (GDPR) and the provisions of Polish law, including the Electronic Communications Law of 12 July 2024
              (as regards cookies and electronic marketing).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Data controller", title: "Data", accent: "controller",
      body: (
        <>
          <P>
            The controller of personal data collected through the Service is <B>Kacper Popko</B>, running a business
            under the name <B>KAJPA Kacper Popko</B> (hereinafter: the “Controller”):
          </P>
          <CompanyBox
            rows={[
              { label: "Tax ID (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Registered address", value: "ul. Zastawie I 37, 16-070 Choroszcz, Poland" },
              { label: "Short name", value: "KAJPA", mono: true },
              { label: "E-mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Phone", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              The Controller has not appointed a data protection officer. The Controller can be contacted on matters
              concerning the processing of personal data via:
            </P>
          </Gap>
          <UL>
            <li>e-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>phone: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>the contact form available on the website.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Scope of data collected", title: "Scope", accent: "of data",
      body: (
        <>
          <P>
            We process the categories of data described below. Purposes, legal bases and retention periods are summarised
            in sections 4 and 5, and recipients in section 6.
          </P>

          <SubH>3.1. Data you provide (order, account, contact)</SubH>
          <UL>
            <li>first and last name, e-mail address, phone number,</li>
            <li>the address of the InPost pickup point (Paczkomat) or — for shipping abroad — the delivery address (street, postcode, city, country),</li>
            <li>personalisation of your unit: the AI unlock code you choose and the first name or nickname printed on the device label,</li>
            <li>a discount code or referral code used in the order,</li>
            <li>
              when you create an account: e-mail address, password (we store only its bcrypt hash), optionally your name;
              when you sign in with Google — the e-mail address, name and profile picture provided by Google,
            </li>
            <li>content saved in your account: notes and tests synchronised with the calculator, AI Chat conversations in the panel (including attached images), the selected AI model and language,</li>
            <li>the content of your correspondence with us (e-mail, contact form, complaint).</li>
          </UL>

          <SubH>3.2. Visit statistics (no cookies)</SubH>
          <P>When a page is displayed, your browser sends a short message to our server. We record:</P>
          <UL>
            <li>a hash of your IP address — 16 characters of a SHA-256 hash with a secret key; the IP address itself is not stored,</li>
            <li>browser information (user agent), the address of the page visited (without parameters containing tokens or payment data) and the domain,</li>
            <li>
              for the first page of a visit: the referring page (referrer), campaign parameters from the address
              (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) and whether the address contained an
              ad click identifier (e.g. <Mono>gclid</Mono>, <Mono>fbclid</Mono> — the value itself is not stored); from this we
              determine the traffic source (search engine, ad, social media, e-mail, AI chat, referral link, direct visit).
            </li>
          </UL>
          <P>
            This mechanism does not store or read anything on your device. If your browser sends a “Do Not Track”
            signal, visits are not recorded. The IP hash is pseudonymised data — we treat it as personal data. We keep
            these data for 180 days.
          </P>

          <SubH>3.3. Anonymous purchase analytics</SubH>
          <P>
            To understand at which step customers abandon a purchase, we count anonymous events: landing page view,
            viewing the purchase section, scroll depth (25/50/75/100%), sections viewed, clicks on marked buttons, FAQ
            questions opened, opening and submitting the order form, changing quantity or country, the result of a discount
            code check (without the code itself), the type of form error, closing the order window, starting a payment and the result of returning from the payment gateway (paid / pending / error).
            With each event we store only: page language, device type (phone/computer), the delivery country selected in
            the form, the payment provider, the approximate time since the page loaded, the traffic channel, the campaign
            name and its medium (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            We do not store IP addresses, user agents, any identifier of a person, device or session, form data or
            cookies — events of one person cannot be linked together. These data do not allow you to be identified, so they
            are collected regardless of your choice in the cookie banner. They are deleted automatically after 395 days
            (13 months).
          </P>

          <SubH>3.4. Order source</SubH>
          <P>
            When you place an order, we record how you found us — the first and last visit (channel, source, medium,
            campaign, first page visited, date). If you consented to analytics cookies, your browser remembers this
            information (key <Mono>km-attr</Mono>, up to 90 days) and sends it with the order. Without that consent nothing is
            stored on your device, and we determine the source by comparing the IP hash of the order with visit statistics
            from the last 30 days (point 3.2). We keep the source together with the order data and use it only to evaluate
            sales channels and to settle the referral program — not for advertising or profiling.
          </P>

          <SubH>3.5. Transaction data</SubH>
          <UL>
            <li>order history, fulfilment status, shipment numbers and tracking status,</li>
            <li>
              payment data — processed by Przelewy24 (BLIK, bank transfer, card) and Stripe (cards and other methods shown in
              the payment form, e.g. Klarna — for international orders and AI token packs); we never receive or store full
              payment card numbers,
            </li>
            <li>invoices and fiscal receipts,</li>
            <li>information about your AI token balance, purchases and activations (including activated licence codes from the box).</li>
          </UL>
          <P>
            After a successful purchase, a “Google Customer Reviews” window may appear asking whether you want to receive a
            survey about your purchase from Google. To show it, we pass your e-mail address, order number, delivery country
            and estimated delivery date to Google’s script. Google sends the survey only if you agree in that window; from
            then on Google processes the data as an independent controller under the{" "}
            <A href="https://policies.google.com/privacy">Google Privacy Policy</A>.
          </P>

          <SubH>3.6. Chat with the AI assistant on the website</SubH>
          <P>When you start a conversation in the chat window on the website (Terms §8), we process:</P>
          <UL>
            <li>the e-mail address provided when starting the conversation,</li>
            <li>the content of your messages and the assistant’s replies, with date and time,</li>
            <li>the address of the page from which the message was sent, the page language and browser information (user agent),</li>
            <li>
              <B>only if you consented to analytics cookies</B>: your visit path on the website (pages visited and sections
              viewed, with time) and a conversation identifier added to the Microsoft Clarity session recording — so we can see
              what you were looking for and answer better. Without this consent the visit path is not collected.
            </li>
          </UL>
          <P>
            The “I am not a robot” check runs a calculation in your browser — it uses no third-party services and sets no
            cookies. The conversation (without your e-mail address) is sent to the AI model provider — Anthropic (Claude), with
            OpenRouter as a fallback (see section 6) — solely to generate a reply.
          </P>

          <SubH>3.7. Task photos and solutions from the KalkMate calculator</SubH>
          <P>
            When you solve a task with a KalkMate calculator linked to your account, the calculator sends to our server a
            photo of the task taken with its built-in camera (JPEG file) or the task text typed on the keypad. We process:
          </P>
          <UL>
            <li>the task photo or typed task text and the generated solution, with date and time,</li>
            <li>the calculator settings used (answer language, level of detail),</li>
            <li>the link to your account — the photo and solution are assigned to the account the calculator was linked to when the task was sent,</li>
            <li>the calculator identifier (Device ID), its firmware version, the last IP address from which it connected to the server, and a technical event log of the device (e.g. restarts, Wi-Fi errors; only the latest entries are kept).</li>
          </UL>
          <P>
            The photo is used to solve the task but may accidentally include personal data — e.g. your handwriting, a name on a
            worksheet or data of other people. <B>Please photograph only the task itself</B> — without names, signatures,
            documents or other personal data.
          </P>
          <P>
            We send the photo (or task text) via OpenRouter, Inc. (USA) to the AI model provider — by default Google (Gemini),
            or, if another model was selected in the customer panel, to that model’s provider (see sections 6 and 7) — solely to
            generate the solution. We do not attach your e-mail address, name or calculator identifier to the request. This is
            part of the service you request (Art. 6(1)(b) GDPR). We do not use task photos or solutions to train AI models.
          </P>
          <P>
            Photos are stored on our server. You can view them together with your task history in the customer panel, and
            authorised persons on the Controller’s side can view them in the admin panel — only to diagnose errors, handle your
            requests and prevent abuse (legitimate interest, Art. 6(1)(f) GDPR). Photos are deleted automatically 180 days after
            they were taken, or earlier when your account is deleted. Task and solution history is kept while your account
            exists and deleted with it. You can request earlier deletion by writing to{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            A calculator can be moved to a different account at most once every 30 days. To enforce this and prevent limits from being circumvented, we store with the calculator the identifier of the account it was last linked to and the date of the last account change — also after the calculator is unpaired (legitimate interest, Art. 6(1)(f) GDPR). The identifier is deleted automatically 30 days after unpairing and the date 30 days after the account change. If you delete your account, the identifier is removed immediately and only the date remains until the end of that period. You may object to this processing by writing to{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Remote help on the calculator</SubH>
          <P>
            If you switch on “Remote help” on the calculator yourself (Settings → WiFi and account), during the session we send
            a live view of the calculator screen to the admin panel and a support person can press keys remotely. A marker is
            visible in the corner of the screen for the whole session; the session expires automatically. The screen view is
            not archived — each new image replaces the previous one.
          </P>

          <SubH>3.9. Newsletter and marketing consent</SubH>
          <P>
            We send the newsletter (news, promotions and coupons) only to people who ticked the voluntary consent — when
            registering, in the order form or in the customer panel. As proof of consent we store: e-mail address, date,
            where consent was given, the consent wording and IP address (no IP address for guest orders without an account).
            When sending we also use your name and language, and newsletter links carry a campaign tag
            (<Mono>utm_source=newsletter</Mono>) so we can see the total number of visits from an issue. We do not track e-mail opens.
          </P>
          <P>
            You can also sign up for the newsletter via a form on the website (e.g. one offering the free PDF “30 matura exam
            problems”). You confirm such a sign-up via a link sent to the address given (until confirmation we keep the address,
            language, sign-up source and IP address — without confirmation about 7 days); consent is recorded only after
            confirmation. You get the material after confirming, and unsubscribing does not take away the downloaded file.
          </P>
          <P>
            Under marketing consent we also send automated messages: a welcome series (up to three messages within about 7 days
            of signing up), seasonal campaigns (e.g. before the matura exam or the start of the school year), an invitation to the
            “Refer a friend” programme and messages with personal discount codes. A personal code is stored in our database
            together with the e-mail address it is linked to (the code only works for an order placed with that address), its
            expiry date and the message it came from. Links in these messages carry a tag of the message type
            (<Mono>utm_source=email&amp;utm_medium=flow</Mono>) so we can see the total number of visits and orders from a message.
          </P>
          <P>
            You can withdraw consent at any time — via the “unsubscribe” link in every message or in the customer panel.
            Without consent we send only service messages (point 3.15), with no advertising content.
          </P>

          <SubH>3.10. Payment reminders</SubH>
          <UL>
            <li>
              <B>Orders paid by BLIK or bank transfer (Przelewy24)</B> that remain unpaid receive one e-mail reminder with a link
              to complete the payment (a few hours after the order). Unpaid orders are cancelled automatically after 30 days.
            </li>
            <li>
              <B>Card payments (Stripe)</B> — if you start a payment and do not complete it, we record your e-mail address, name,
              language, country, amount and basket summary and send <B>one</B> reminder (2–48 hours later, at most one per 7 days).
              If you do not have active marketing consent (point 3.9), the reminder contains no discounts or advertising (basis:
              legitimate interest). If you do, the reminder may contain a personal 5% code — valid for 4 days, single use, linked to
              your e-mail address (at most one such code per 30 days) — and, if the code remains unused, one message shortly before
              it expires (basis: consent). The message contains an “unsubscribe” link; we remember the opt-out (e-mail address
              only) so we never remind you again. Records of abandoned payments are deleted after 30 days.
            </li>
          </UL>

          <SubH>3.11. Review requests and publication of reviews</SubH>
          <P>
            5–14 days after a paid order is delivered we may send one review request (no more than once every 60 days per
            address; we do not ask addresses that unsubscribed from the newsletter). If you leave a review, we store the rating,
            text, signature (e.g. “John S.”), language and date. We publish the review on the website (with signature, rating
            and date) only with the consent you tick in the review form and after checking that it complies with the Terms.
            Through the store form, only people who bought and received the product can leave a review (link from the order).
            We also publish earlier customer reviews collected before the store launched (review form, Allegro) — with first
            name and last-name initial, town, rating and date, only with their authors’ consent (Terms §11).
          </P>

          <SubH>3.12. Referral program</SubH>
          <P>
            If you take part in the referral program (Terms §9), we process your referral code, orders placed with your code
            (without buyers’ data — you only see the number and value), commissions and — for payouts — the account holder’s
            name, bank account number (IBAN) and data needed for tax settlements. A referral code from a referral link
            (<Mono>?ref=</Mono>) is remembered by your browser for up to 30 days so that the discount applies when you order (section 9).
          </P>

          <SubH>3.13. Correspondence and customer service</SubH>
          <P>
            Messages sent to <Mono>kontakt@kalkmate.pl</Mono> or via the contact form are kept in our mailbox. To reply faster we may
            prepare a <B>draft</B> reply with an AI model (Anthropic — Claude, with OpenRouter as a fallback), sending it the message
            and the data of your orders needed to answer. A human always reads, edits and sends the draft — the AI never sends
            messages on its own or makes decisions about your case.
          </P>

          <SubH>3.14. International shipping and customs</SubH>
          <P>
            For shipments abroad we pass the recipient’s name, delivery address, phone and e-mail to the carrier (see section 6).
            For shipments outside the European Union the carrier and the customs authorities of the destination country also
            receive customs documents (description and value of the goods, recipient data) — this is necessary to perform the
            contract.
          </P>

          <SubH>3.15. Automated messages and the sending log</SubH>
          <P>
            Some messages are sent automatically when a specific event occurs. <B>Service messages</B> (no advertising, to perform
            the contract or based on our legitimate interest in customer care): notice that the parcel is being prepared (packed)
            and has been shipped, tips on setting up and using the calculator after delivery, a notice when the AI token balance
            on your account is low (at most once every 30 days), messages about a gift card and a “Refer a friend” reward, and
            messages for partners in the referral program (sales summaries, reminders about a balance available for payout —
            summaries can be switched off in the panel). <B>Marketing messages</B> (welcome series, seasonal campaigns, “Refer a
            friend” invitation, personal discount codes) are sent only with active consent (point 3.9).
          </P>
          <P>
            Every sending is recorded in a log: e-mail address, message type, event identifier (e.g. order number), language,
            status and date. The log ensures the same message is not sent twice, lets us demonstrate that a marketing message was
            sent with valid consent, and is used for counting sends. We do not track e-mail opens (no tracking pixels).
          </P>

          <SubH>3.16. Back-in-stock notification</SubH>
          <P>
            If you sign up via the “Notify me when available” form, we store your e-mail address, the product, language and the
            sign-up date solely to send one message when the product is back on sale (basis: Art. 6(1)(b) GDPR — a service at
            your request). Signing up is not consent to the newsletter. We delete the address once the notification is sent, and
            at the latest 180 days after sign-up; earlier on request.
          </P>

          <SubH>3.17. Gift cards</SubH>
          <P>
            When a gift card is bought we process the buyer’s name and e-mail address, the recipient’s name and e-mail address,
            the personal message, the card value, the chosen sending date, payment data and the card code. The recipient’s
            address is used only to send them the card on the chosen day (and any service messages about that card) — it is not
            added to the newsletter. When giving the recipient’s data the buyer should let them know; the recipient may exercise
            their rights at any time (section 8).
          </P>

          <SubH>3.18. “Refer a friend” programme</SubH>
          <P>
            A customer with an account and a paid order receives a personal referral code. When someone orders with that code we
            record the link: code, order number, the referred person’s account or e-mail address, the number of tokens and the
            reward status (pending / granted / reversed). We check whether the referred person is buying for the first time and
            that it is not a self-referral. In the panel the referrer sees only the number of referrals and rewards — without the
            referred persons’ data. Basis: Art. 6(1)(b) GDPR (programme terms, Terms §13).
          </P>
          <P>
            Calculator rental and identity verification for rental without a deposit are offered only in Poland and are
            described in the <A href="/polityka-prywatnosci#sek-3">Polish version</A> of this policy.
          </P>
          <SubH>3.19. KalkMate mobile app (Bluetooth)</SubH>
          <P>
            The KalkMate mobile app (iOS and Android) connects to your calculator over Bluetooth Low Energy. It lets
            the calculator send tasks over the phone’s internet connection when it has no Wi-Fi (“Internet via phone”),
            and lets you change the calculator’s settings, view the history, notes and tests stored on it, edit notes
            and update the calculator’s software. The Bluetooth features work without an account or a login; signing in
            to your KalkMate account in the app is optional (see below).
          </P>
          <UL>
            <li>
              <B>Pairing.</B> The phone connects only to a calculator it has been paired with using the code shown on
              the calculator’s screen (you start pairing mode in the calculator’s menu). The Bluetooth connection is
              encrypted. The calculator remembers at most 3 paired phones; you can remove them on the calculator, and
              a factory reset removes all of them.
            </li>
            <li>
              <B>Internet via phone — no access to the content.</B> The calculator encrypts its connection to our
              server (TLS) all the way from the calculator to the server. The app forwards only encrypted data and only
              to KalkMate servers (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>) —
              neither the app nor the phone can see the task, photo, solution or the calculator’s credentials, and they
              do not store them. The task is processed exactly as over Wi-Fi (point 3.7).
            </li>
            <li>
              <B>What we record on the server.</B> For a task sent via the phone we additionally record that it came
              through the app and the app’s platform and version (e.g. <Mono>ios/1.0.0</Mono>), together with the
              calculator ID. The calculator’s last IP address is then the address of the network the phone uses. This
              is used for statistics, troubleshooting and abuse prevention (rate limits). For a software update the app
              downloads the file directly from our server using a ticket valid for 24 hours issued for your calculator —
              the server then sees the phone’s IP address and the calculator ID from the ticket.
            </li>
            <li>
              <B>What stays on the phone.</B> Only the data needed to reconnect: Bluetooth pairing keys (managed by the
              phone’s operating system), the calculator’s ID and name and — if you choose so — the AI code in the
              system’s protected storage (iOS Keychain / Android Keystore), unlocked with biometrics or the phone’s
              passcode and excluded from backups. The app only displays the history, notes and tests by reading them
              from the calculator and does not store them on the phone. An update file is kept temporarily and deleted
              after installation, at the latest after 7 days. The app contains no ads and no analytics tools.
            </li>
            <li>
              <B>KalkMate account in the app (iOS, optional).</B> You can sign in in the app to the same account you
              use on kalkmate.pl — with your e-mail and password or with “Sign in with Apple” — and also create an
              account, reset your password (we send the link by e-mail) and <B>delete your account directly in the
              app</B> (same scope as in the web panel, section 8). Once you are signed in, the app downloads from our
              server and displays your account data: profile, orders and shipping status, calculators linked to the
              account, AI token balance and history, solution history, notes and tests, your “Refer a friend” code,
              partner programme data and e-mail notification settings — just like the web panel, without storing them
              permanently on the phone. With “Sign in with Apple” we receive from Apple your Apple account identifier
              (linked to your KalkMate account), your e-mail address and — only on the first sign-in and if you share
              it — your name; if you choose “Hide My Email”, we only receive Apple’s relay address
              (<Mono>…@privaterelay.appleid.com</Mono>), to which we send account messages. We link Apple to an
              existing account only when Apple confirms the e-mail address. After you sign in, the app keeps a session
              token (random, valid for up to 60 days, renewed) in the iOS Keychain, on this device only and without an
              iCloud copy; on the server we store only its hash, the device name and the time of last use. Signing out,
              changing or resetting your password or deleting the account invalidates the session. When you delete the
              account we also revoke the “Sign in with Apple” access. The app does not sell AI tokens or any other
              content — it only shows your balance.
            </li>
            <li>
              <B>Push notifications (iOS and Android, optional).</B> If you allow notifications after signing in, we
              store this phone’s push notification token on our server — from Apple (APNs) on iPhone, from Google
              (Firebase Cloud Messaging) on Android — linked to your account and app session, together with the app
              language and the categories you choose (orders and deliveries, AI tokens, calculator updates).
              Notifications are sent through the Apple Push Notification service (iOS) or Google’s Firebase Cloud
              Messaging (Android) and contain e.g. an order number, shipment status, token balance or software
              version — never the content of your problems or solutions. We delete the token when you sign out,
              delete your account or when Apple or Google reports it as no longer valid. You can turn categories off
              in the app (Account → Push notifications) and all notifications in iOS or Android settings. Legal
              basis: Art. 6(1)(b) GDPR.
            </li>
            <li>
              <B>Permissions.</B> Bluetooth (on Android: “Nearby devices”; on Android 11 and older the system also
              requires the location permission to scan for Bluetooth devices — the app does not read your location),
              internet access, notifications (optional — e.g. that the calculator is sending a task via the phone) and
              running in the background (so the calculator can send a task while the app is not open; on Android a
              persistent notification is shown). You can revoke these permissions at any time in the phone’s settings —
              the calculator keeps working over Wi-Fi.
            </li>
          </UL>
          <P>
            You download the app from the App Store (Apple) or Google Play (Google); the store operators process data
            related to downloading and updating the app as separate controllers under their own rules. Legal basis:
            Art. 6(1)(b) GDPR (a service you request) and, for statistics and abuse prevention, Art. 6(1)(f) GDPR
            (legitimate interest).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Purpose and legal basis", title: "Purpose", accent: "of processing",
      body: (
        <>
          <P>Overview of processing purposes and the corresponding legal bases under the GDPR.</P>
          <BasisTable
            head={["Purpose of processing", "Legal basis (GDPR)"]}
            rows={[
              ["Performance of the sales contract, including personalisation of the unit (AI code, name on the label)", "Art. 6(1)(b) GDPR"],
              ["Payment processing (Przelewy24, Stripe)", "Art. 6(1)(b) GDPR"],
              ["Account management, sign-in (including with Google), notes and tests", "Art. 6(1)(b) GDPR"],
              ["Providing the AI Chat service in the panel", "Art. 6(1)(b) GDPR"],
              ["Solving tasks with the KalkMate calculator (sending the task photo or text to the AI model, task and photo history in the customer panel)", "Art. 6(1)(b) GDPR"],
              ["KalkMate mobile app: forwarding encrypted tasks via the phone, calculator settings, notes and updates", "Art. 6(1)(b) GDPR"],
              ["How a task was sent (Wi-Fi / phone, app version) — statistics, troubleshooting, rate limits", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Storing and viewing task photos to diagnose errors, handle requests and prevent abuse", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Limiting account changes of a calculator (identifier of the last account, date of change) — preventing limits from being circumvented", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Remote help on the calculator (at your request)", "Art. 6(1)(b) GDPR"],
              ["Chat with the AI assistant on the website (conversation, e-mail, reply by e-mail)", "Art. 6(1)(b) GDPR (service at your request)"],
              ["Reviewing chat conversations to improve support and the assistant", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Linking the visit path and Clarity recording to the conversation", "Art. 6(1)(a) GDPR (consent to analytics cookies)"],
              ["Shipping products, including international shipping and customs clearance", "Art. 6(1)(b) and (c) GDPR"],
              ["Establishing, pursuing and defending claims", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Handling complaints and correspondence, including AI-assisted reply drafts", "Art. 6(1)(b), (c) and (f) GDPR"],
              ["Issuing invoices and receipts, keeping accounting records", "Art. 6(1)(c) GDPR (legal obligation)"],
              ["Referral program (code, commissions, payouts)", "Art. 6(1)(b) and (c) GDPR"],
              ["Newsletter and commercial information by e-mail", "Art. 6(1)(a) GDPR (consent) with Art. 398 of the Polish Electronic Communications Law"],
              ["Keeping proof of marketing consent and the list of unsubscribed addresses", "Art. 6(1)(c) and (f) GDPR (accountability)"],
              ["Reminder about an unpaid order (Przelewy24)", "Art. 6(1)(b) GDPR"],
              ["One reminder about an unfinished card payment (Stripe) without a discount", "Art. 6(1)(f) GDPR (legitimate interest; opt-out available)"],
              ["Unfinished-payment reminder with a personal discount code, welcome series, seasonal campaigns, “Refer a friend” invitation", "Art. 6(1)(a) GDPR (consent) with Art. 398 of the Polish Electronic Communications Law"],
              ["Personal discount code linked to an e-mail address (check at checkout)", "Art. 6(1)(b) GDPR"],
              ["Automated service messages (shipping, tips after purchase, low token balance, partner messages)", "Art. 6(1)(b) and (f) GDPR"],
              ["Log of automated messages (duplicate protection, accountability for consents)", "Art. 6(1)(c) and (f) GDPR"],
              ["Back-in-stock notification", "Art. 6(1)(b) GDPR (service at your request)"],
              ["Gift card (buyer and recipient)", "Art. 6(1)(b) GDPR; recipient’s data — Art. 6(1)(f) GDPR (delivering the card)"],
              ["“Refer a friend” programme (code, discount, token reward)", "Art. 6(1)(b) GDPR"],
              ["Review request after delivery", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Publishing a review with a signature", "Art. 6(1)(a) GDPR (consent)"],
              ["Cookie-free visit statistics (IP hash, page, traffic source)", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Determining the order source from visit statistics", "Art. 6(1)(f) GDPR (legitimate interest)"],
              ["Remembering the traffic source in the browser (km-attr) and Microsoft Clarity", "Art. 6(1)(a) GDPR (consent to analytics cookies)"],
              ["Anonymous purchase analytics (funnel)", "Anonymous data — the GDPR does not apply"],
              ["Backups, security, rate limiting, abuse prevention", "Art. 6(1)(f) GDPR (legitimate interest)"],
            ]}
          />
          <Gap>
            <P>
              Providing data is voluntary but necessary to conclude and perform the contract (e.g. we cannot ship an order
              without a delivery address). Providing data for the newsletter and reviews is entirely voluntary.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Retention period", title: "Retention", accent: "period",
      body: (
        <>
          <P>
            We keep personal data for the periods required by law or for as long as necessary to achieve the purposes of
            processing:
          </P>
          <ULWide>
            <li><B>Transaction data, invoices and receipts:</B> 5 years from the end of the calendar year in which the tax obligation arose.</li>
            <li><B>Contract data:</B> for the term of the contract and for the period required by law (e.g. 6 years due to the limitation period for claims).</li>
            <li><B>Order source:</B> together with the order data.</li>
            <li><B>Account, notes, tests:</B> until the account is deleted (you can do this yourself in the panel). Orders are then kept without a link to the account, to the extent required by law.</li>
            <li><B>AI token data</B> (balance, pack purchases, activated codes)<B>:</B> while the account exists and for 3 years after its deletion.</li>
            <li><B>AI Chat history:</B> until the conversation or account is deleted by the user.</li>
            <li><B>Task photos from the calculator:</B> 180 days from when the photo was taken, then deleted automatically; earlier — upon account deletion or at your request.</li>
            <li><B>How a task was sent</B> (Wi-Fi / phone, app version)<B>:</B> together with the task history; the calculator’s last connection method — together with the calculator’s data.</li>
            <li><B>Task and solution history from the calculator</B> (typed task text, solution, date)<B>:</B> while the account exists; deleted with the account or earlier at your request.</li>
            <li><B>Link between calculator and account:</B> identifier of the last account — 30 days after the calculator is unpaired (removed immediately when the account is deleted); date of the last account change — 30 days from the change.</li>
            <li><B>Visit statistics</B> (IP hash, browser, pages, traffic source)<B>:</B> 180 days, then deleted automatically.</li>
            <li><B>Anonymous purchase analytics:</B> 395 days (13 months), then deleted automatically.</li>
            <li><B>Microsoft Clarity</B> (only with consent)<B>:</B> according to Microsoft’s rules — session recordings generally up to 30 days, aggregated data up to 13 months.</li>
            <li><B>Newsletter:</B> until consent is withdrawn. Proof of consent and of its withdrawal is kept for the limitation period for claims (up to 6 years) or until the account is deleted; an address unsubscribed from the newsletter or reminders stays on the opt-out list so we never write to it again.</li>
            <li><B>Unfinished card payments:</B> 30 days.</li>
            <li><B>Log of automated messages:</B> 24 months from sending, then deleted automatically.</li>
            <li><B>Personal discount codes linked to an e-mail address:</B> the address is removed from the code automatically 24 months after it expires; a code used in an order stays in the order data.</li>
            <li><B>“Notify me when available” sign-ups:</B> until the notification is sent, at most 180 days.</li>
            <li><B>Unconfirmed newsletter sign-ups:</B> until the confirmation link expires (7 days), then deleted automatically (within the following day at the latest).</li>
            <li><B>Gift cards:</B> like transaction data — 5 years from the end of the calendar year in which the card was paid.</li>
            <li><B>“Refer a friend” programme:</B> for as long as the referrer’s account exists; reward (token) data — like data related to AI tokens.</li>
            <li><B>Reviews:</B> a published review — until it is removed at your request (or by us); other review request data — together with the order data.</li>
            <li><B>Website chat conversations</B> (e-mail, content, visit path)<B>:</B> 12 months from the last message in the conversation, then deleted automatically; earlier at your request.</li>
            <li><B>E-mail correspondence:</B> as long as needed to handle the matter and then until the limitation period for possible claims expires.</li>
            <li><B>Referral program:</B> for the duration of participation; payout data — 5 years from the end of the tax year.</li>
            <li><B>Database backups:</B> backups on the server — 30 days (always at least the 7 most recent); off-server backups (on the Controller’s own private server in Poland) — 90 days. Data deleted from the database disappear from backups as they rotate.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Data sharing", title: "Data sharing", accent: "",
      body: (
        <>
          <P>Personal data may be shared with the following categories of recipients:</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznań, Poland – payment operator for BLIK, bank transfers and cards.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Ireland) – payment operator for cards and other methods in international orders and AI token packs. If you choose <B>Klarna</B> pay-later, Klarna processes your data as an independent controller (including for creditworthiness assessment).</li>
            <li><B>InPost</B> – delivery to parcel lockers; the locker selection map (InPost Geowidget) is loaded from InPost’s servers only when you open it in the order form.</li>
            <li><B>Shipping intermediaries and carriers</B> – Base Courier (formerly BLPaczka) and Furgonetka (shipment booking) and the carriers delivering the parcel (InPost, DPD, UPS, GLS and others named in the shipping notice); for shipments outside the EU — also customs agents and authorities of the destination country.</li>
            <li><B>E-mail hosting provider</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Poland (KRS 0000939910, NIP 9721323212) (sending transactional e-mails and the newsletter, the kontakt@kalkmate.pl mailbox).</li>
            <li><B>Server (VPS) provider</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Poland (KRS 0000220286, NIP 8992520556), data centre in Milan (Italy, EU) (storing the database, task photos and Service files).</li>
                        <li><B>OpenRouter, Inc.</B> (USA) – intermediary providing access to AI models; receives AI Chat messages from the panel and task photos and text sent from the KalkMate calculator (point 3.7), and as a fallback — website chat messages. We do not send it your e-mail address.</li>
            <li><B>AI model providers</B> (via OpenRouter) – by default Google (Gemini); if another model is selected in the customer panel — its provider (currently models from Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI and Perplexity, among others, are available) or an entity serving that model on behalf of OpenRouter. They receive the content of the request, including the task photo or text from the calculator, solely to generate a reply; we have disabled the use of requests for model training in the OpenRouter settings, and DeepSeek and Qwen models are served by providers chosen by OpenRouter, not by their Chinese developers.</li>
            <li><B>Anthropic, PBC</B> (USA) – the Claude AI model: replies in the website chat (point 3.6), draft replies to correspondence (point 3.13) and translation of newsletter content.</li>
            <li><B>Google</B> – sign-in with a Google account (if you choose it), the “Google Customer Reviews” window after a purchase (point 3.5) and delivery of push notifications on Android — Firebase Cloud Messaging (if you turn them on, point 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – analytics tool (heatmaps, session recordings) used only after consent to analytics cookies — see section 9.</li>
            <li><B>Accounting software provider</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Warsaw, Poland (KRS 0000424600, NIP 5222885734) — online accounting system (bookkeeping, invoice data).</li>
            <li><B>Entities authorised by law</B> – public authorities, including tax and customs authorities, and courts (where required by law).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Entities processing data on our behalf do so under data processing agreements and are obliged to keep the data
              confidential and apply appropriate security measures. Payment operators, carriers, Google (for the survey),
              Klarna and public authorities may be independent controllers — they then process data under their own rules.
              We do not sell personal data.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Transfers outside the EEA", title: "Transfers", accent: "outside the EEA",
      body: (
        <>
          <P>
            Some recipients (including OpenRouter, Anthropic, AI model providers, Google, Microsoft and US companies of the
            Stripe group) may process data outside the European Economic Area (EEA), in particular in the USA. In such cases:
          </P>
          <UL>
            <li>the transfer is based on a European Commission adequacy decision (for entities certified under the EU-US Data Privacy Framework) or on standard contractual clauses approved by the European Commission,</li>
            <li>when an order is shipped to a country outside the EEA, we pass the recipient’s data to the carrier and the customs authorities of that country because it is necessary to perform the contract (Art. 49(1)(b) GDPR).</li>
          </UL>
          <Gap>
            <P>You can obtain a copy of the safeguards applied by writing to <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "User rights", title: "User", accent: "rights",
      body: (
        <>
          <P>Under the GDPR you have the following rights:</P>

          <SubH>8.1. Access — Art. 15 GDPR</SubH>
          <P>
            You have the right to obtain confirmation as to whether we process your personal data and, if so, to access
            them and receive a copy.
          </P>

          <SubH>8.2. Rectification — Art. 16 GDPR</SubH>
          <P>You have the right to request the prompt correction of inaccurate data or completion of incomplete data.</P>

          <SubH>8.3. Erasure (“right to be forgotten”) — Art. 17 GDPR</SubH>
          <P>
            In certain cases you have the right to request erasure of your personal data. You can delete your account
            yourself in the customer panel — we then delete the account, notes, tests, AI Chat conversations, calculator task
            history and photos, and consents; orders are kept to the extent required by law.
          </P>

          <SubH>8.4. Restriction of processing — Art. 18 GDPR</SubH>
          <P>In certain situations you may request restriction of processing.</P>

          <SubH>8.5. Data portability — Art. 20 GDPR</SubH>
          <P>
            You have the right to receive your data in a structured, commonly used, machine-readable format and to transmit
            it to another controller.
          </P>

          <SubH>8.6. Objection — Art. 21 GDPR</SubH>
          <P>
            You have the right to object to processing for marketing purposes or based on legitimate interest (e.g. visit
            statistics, determining the order source, payment reminders, review requests, automated service messages). You can opt out of payment
            reminders and review requests via the link in the message.
          </P>

          <SubH>8.7. Withdrawal of consent — Art. 7(3) GDPR</SubH>
          <P>
            Where processing is based on consent, you may withdraw it at any time (newsletter — “unsubscribe” link or customer
            panel; analytics cookies — section 9; review publication — by e-mail). Withdrawal does not affect the lawfulness of
            processing before withdrawal.
          </P>

          <SubH>8.8. Complaint to the supervisory authority — Art. 77 GDPR</SubH>
          <P>
            You have the right to lodge a complaint with the President of the Personal Data Protection Office (PUODO) in Poland
            or with the supervisory authority in your country of residence if you believe that the processing of your data
            infringes the GDPR.
          </P>
          <InfoBox title="PUODO · contact">
            ul. Stawki 2, 00-193 Warszawa, Poland<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>To exercise the above rights, please contact us by e-mail or via the contact form.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. What cookies and browser storage are</SubH>
          <P>
            Cookies are small text files saved on the user’s device when visiting a website. Browser storage
            (localStorage, sessionStorage) works similarly — below we describe both together.
          </P>

          <SubH>9.2. Categories and consent</SubH>
          <ULWide>
            <li><B>Essential</B> — needed for features you request (sign-in, cart, order form, payment, chat, remembering your banner choice). They do not require consent.</li>
            <li><B>Analytics</B> — Microsoft Clarity (heatmaps, session recordings), remembering the traffic source and the visit path attached to a chat conversation. We use them <B>only after you click “Accept all”</B> in the consent banner.</li>
          </ULWide>
          <P>
            We do not use advertising cookies or ad network pixels. Visit statistics (point 3.2) and anonymous purchase
            analytics (point 3.3) work without cookies and without storing anything on your device.
          </P>

          <SubH>9.3. List of cookies and browser storage keys</SubH>
          <DataTable
            head={["Name", "Type", "Purpose", "Duration", "Category"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "your choice in the consent banner (version, choice, date)", "until changed", "essential"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "signed-in user session", "30 days", "essential"],
              ["next-auth.csrf-token, next-auth.callback-url (also with __Host- / __Secure- prefix)", "cookie", "CSRF protection for sign-in, return after sign-in", "browser session", "essential"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "securing sign-in with Google", "up to 15 min", "essential"],
              ["km_post_auth_redirect", "localStorage", "return to the right page after registration or e-mail confirmation", "24 h", "essential"],
              ["km_cart", "localStorage", "cart contents", "until the cart is emptied", "essential"],
              ["km_checkout_ctx", "sessionStorage", "country and e-mail from the form during the redirect to payment", "until the tab is closed", "essential"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "card payment fraud prevention — set by Stripe after you open the order form (or after analytics consent, when the Klarna payment message is shown)", "1 year / 30 min", "essential"],
              ["km_ref", "localStorage", "referral code from a referral link so the discount applies when you order", "30 days", "essential (at your request — visit via a link with a code)"],
              ["kalkmate-panel-lang", "localStorage", "customer panel language", "until changed", "essential"],
              ["km-support-chat", "localStorage", "your chat conversation identifier (continue after reload)", "until you click “End”", "essential"],
              ["km-support-journey", "sessionStorage", "visit path attached to the chat conversation (point 3.6)", "until the tab is closed", "analytics (consent)"],
              ["km-attr", "localStorage", "first and last traffic source, sent with the order (point 3.4)", "90 days", "analytics (consent)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "recognising returning users, session recordings, heatmaps", "session to 1 year (per Microsoft)", "analytics (consent)"],
            ]}
          />
          <P>
            The “Google Customer Reviews” window after a purchase (point 3.5) loads a Google script, which may set its own
            Google cookies under Google’s policy. The admin panel (staff only) uses a separate session cookie.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity is loaded only after consent to analytics cookies in the consent banner (“Accept all”). We do
            not record the customer panel, sign-in and registration pages, calculator pairing or the review form, and recording
            stops when the page address contains tokens or payment data. Data are processed by Microsoft Corporation in
            accordance with the <A href="https://learn.microsoft.com/en-us/clarity/faq">Microsoft Clarity privacy policy</A>.
          </P>

          <SubH>9.5. Changing your decision and managing cookies</SubH>
          <P>
            You can change or withdraw consent at any time via the “Cookie settings” link in the footer of every page — the
            consent banner will appear again; after choosing “Essential only” we delete the analytics cookies and data stored
            in your browser and the analytics tools stop working. You can also block cookies in
            your browser settings; however, disabling essential cookies may prevent sign-in, using the cart or placing an order.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Data security", title: "Security", accent: "",
      body: (
        <>
          <P>We apply appropriate technical and organisational measures to protect personal data against:</P>
          <UL>
            <li>unauthorised access,</li>
            <li>loss,</li>
            <li>destruction,</li>
            <li>unauthorised modification,</li>
            <li>unauthorised disclosure.</li>
          </UL>
          <Gap size={5}>
            <P>In particular, we use:</P>
          </Gap>
          <UL>
            <li>SSL/TLS (HTTPS) encryption, also between the calculator and the server,</li>
            <li>an encrypted Bluetooth connection to the mobile app, available only to phones paired with the code shown on the calculator’s screen; tasks sent via the phone are encrypted all the way between the calculator and the server (point 3.19),</li>
            <li>secure password storage (bcrypt with salt),</li>
            <li>secure user sessions (HttpOnly, Secure cookies),</li>
            <li>pseudonymisation of IP addresses in statistics (hash with a secret key),</li>
            <li>access to data restricted to authorised persons, with two-factor sign-in to the admin panel,</li>
            <li>rate limits and protection against bots,</li>
            <li>regular software and system updates,</li>
            <li>infrastructure security monitoring,</li>
            <li>daily database backups with access restricted to the Controller.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automation and profiling", title: "Automation", accent: "",
      body: (
        <>
          <P>
            The Service does not use automated decision-making, including profiling, that would produce legal effects for
            Users or similarly significantly affect them.
          </P>
          <Gap>
            <P>
              AI Chat in the panel, task solving from the calculator and the website chat assistant are supporting tools that
              answer users’ questions but do not make automated decisions with legal effect. The visit path linked to a
              conversation (only with consent) is used solely to tailor the reply and improve the website. The order source and
              visit statistics are used only to evaluate sales channels — we do not build customer profiles from them or target
              ads. We inform you in the chat window that you are talking to an AI.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Children’s data", title: "Children’s", accent: "data",
      body: (
        <>
          <P>
            The KalkMate.pl Service may be used by minors (secondary school students). If a user is under 18, purchasing the
            calculator and using AI Chat requires the consent of a parent or legal guardian.
          </P>
          <Gap>
            <P>
              We do not knowingly collect personal data of children under 13 without the consent of their parents/guardians.
              A person under 16 may consent to the newsletter, review publication or analytics cookies only with the consent of
              a parent or legal guardian.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Policy changes", title: "Policy", accent: "changes",
      body: (
        <>
          <P>
            This Privacy Policy may change due to technological developments, changes in the law or changes in the Service’s
            activities.
          </P>
          <Gap>
            <P>We will inform Users of any material changes via:</P>
          </Gap>
          <UL>
            <li>a notice on the Service’s home page,</li>
            <li>an e-mail (for registered users).</li>
          </UL>
          <Gap>
            <P>
              The current version of the Privacy Policy is always available at:{" "}
              <A href="/en/polityka-prywatnosci">kalkmate.pl/en/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Change history</SubH>
          <UL>
            <li><B>2026-12-22</B> — push notifications on Android via Google’s Firebase Cloud Messaging (point 3.19, section 6); limit on changing a calculator’s account: identifier of the last account and date of change (point 3.7, sections 4 and 5).</li>
            <li><B>2026-12-21</B> — KalkMate mobile app: Bluetooth, “Internet via phone”, updates via the phone, permissions, KalkMate account in the iOS app with “Sign in with Apple” and account deletion (point 3.19, sections 4, 5 and 10).</li>
            <li><B>2026-12-19</B> — automated messages (service and marketing) and the sending log (point 3.15), unfinished-payment reminder with a 5% code for people who have consented (point 3.10), newsletter sign-up form and the “30 matura exam problems” material (point 3.9), back-in-stock notification (point 3.16), gift cards (point 3.17), “Refer a friend” programme (point 3.18); new retention periods (section 5).</li>
            <li><B>2026-12-14</B> — cookie-free visit statistics, anonymous purchase analytics, order source, newsletter and marketing consent, payment reminders, review requests, Google Customer Reviews, Anthropic (Claude), carriers and customs, remote help, list of cookies and browser storage; corrected provider details (e-mail, database).</li>
            <li><B>2026-12-02</B> — task photos from the calculator.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Contact", title: "Contact", accent: "",
      body: (
        <>
          <P>Please send any questions about the processing of personal data and the exercise of your rights to:</P>
          <UL>
            <li>E-mail: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Phone: <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>the <A href="/en/pomoc#kontakt">contact form</A>{" "}available on the website.</li>
          </UL>
          <Gap size={5}>
            <P>We reply without undue delay and in any event within one month of receiving a request (Art. 12(3) GDPR).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Thank you for your trust and for using KalkMate.pl. We attach particular importance to protecting your privacy and
      the security of your personal data.
    </>
  ),
  footerNote: "Last updated · 2026-12-22 (push notifications on Android)",
  otherDocLabel: "→ Terms of Service",
  homeLabel: "← Home page",
};

export default doc;
