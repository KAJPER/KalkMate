import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie angielskie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Terms of Service: orders, returns and warranty | KalkMate",
  metaDescription:
    "KalkMate shop Terms of Service: orders, payments (Przelewy24, card), delivery (free InPost in Poland), right of withdrawal and the exception for the personalised device, 24-month warranty and chat with an AI assistant.",
  badge: "Compliant with the Polish Consumer Rights Act",
  dateLabel: "Effective from · 2026-12-21",
  eyebrow: "[ terms ] · 15 sections",
  h1: "Terms of",
  h1Accent: "Service",
  intro: "Rules for placing orders, payments, delivery, returns and complaints in the kalkmate.pl online shop.",
  bindingNote: (
    <>
      This is a translation provided for convenience. The legally binding version is the Polish one — in case
      of any discrepancy, the <A href="/regulamin">Polish version</A> prevails.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "General provisions", title: "General", accent: "provisions",
      body: (
        <>
          <P>
            These Terms of Service set out the rules for the sale of products in the online shop
            available at kalkmate.pl, operated by <B>Kacper Popko</B>{" "}
            conducting business under the name <B>KAJPA Kacper Popko</B>,
            hereinafter referred to as the “Seller”.
          </P>
          <CompanyBox
            rows={[
              { label: "Tax ID (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Registered address", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Orders", title: "Orders", accent: "",
      body: (
        <OL>
          <li>Orders are accepted through the kalkmate.pl website 24 hours a day, 7 days a week.</li>
          <li>Placing an order constitutes acceptance of these Terms of Service.</li>
          <li>After placing an order, the Buyer receives a confirmation at the e-mail address provided.</li>
          <li>The Seller reserves the right to refuse to fulfill an order in justified cases.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Prices and payments", title: "Prices", accent: "and payments",
      body: (
        <OL>
          <li>All prices shown on the website are gross prices (including VAT).</li>
          <li>Payments are handled by the Przelewy24 service (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Available payment methods: payment card, BLIK, bank transfer and other methods available in the Przelewy24 service.</li>
          <li>
            Payments for international orders (in EUR) and for AI token packs may be handled by Stripe (Stripe Payments
            Europe Ltd., Ireland) — by payment card or another method shown in the payment form (e.g. Klarna). For Klarna
            pay-later, Klarna’s terms also apply.
          </li>
          <li>
            An order paid by BLIK or bank transfer that is not paid within 30 days of being placed is cancelled
            automatically. Before that, the Seller may send one payment reminder (see §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Fulfillment and delivery", title: "Fulfillment", accent: "and delivery",
      body: (
        <OL>
          <li>The KalkMate product is manufactured to order as the Seller’s own production.</li>
          <li>The fulfillment time is up to 4 weeks from the moment the payment is booked. The standard fulfillment time is 1–2 weeks.</li>
          <li>Delivery within Poland is made via InPost (parcel locker — Paczkomat). Delivery cost within Poland: PLN 0.</li>
          <li>International delivery (EU countries): EUR 20. Delivery outside the EU: EUR 35. International parcels are delivered to the given address by a carrier chosen by the Seller (e.g. DPD, UPS, GLS).</li>
          <li>
            Parcels to countries outside the European Union are subject to customs clearance in the recipient’s country.
            The Seller provides the carrier and customs authorities with the data and documents needed for clearance.
            The product price and delivery cost do not include import charges of the recipient’s country. Customs duties,
            import taxes (e.g. import VAT) and carrier or customs clearance fees are borne by the Buyer — their amount and
            exemption thresholds depend on the law of the recipient’s country and are collected by the carrier or customs
            office on delivery. Before purchase the Buyer may ask the Seller for estimated charges for their country.
          </li>
          <li>The Buyer receives the shipment tracking number once the parcel has been dispatched.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Right of withdrawal", title: "Right of", accent: "withdrawal",
      body: (
        <>
          <P>
            The Consumer has the right to withdraw from a distance contract within 14 calendar days
            without giving any reason, subject to the exception described below.
          </P>
          <Callout title="Exception — device personalized to order">
            <CalloutP>
              Each KalkMate device is individually personalized at the Consumer’s request before
              shipping: (a) the AI-feature unlock code chosen by the Consumer in the order form is
              loaded onto it, and (b) the name/nickname provided by the Consumer is printed on the label
              of that unit. Pursuant to{" "}
              <B>Art. 38(3) of the Polish Consumer Rights Act of 30 May 2014</B>,
              the right of withdrawal does not apply to goods manufactured to the consumer’s
              specifications or intended to meet the consumer’s individual needs. This information and
              the requirement to give separate consent are presented to the Consumer before the contract
              is concluded, in the order form.
            </CalloutP>
            <CalloutP className="mt-3">
              This exception <B>does not apply</B> to purchases of AI token
              packages (top-ups), for which the right of withdrawal applies under the general rules.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              The following paragraphs apply to cases in which the right of withdrawal is available
              (i.e. purchases other than a personalized KalkMate device):
            </P>
          </div>
          <OL>
            <li>The withdrawal period expires 14 days after the day on which the Consumer took possession of the goods.</li>
            <li>To exercise the right of withdrawal, the Consumer must inform the Seller of their decision by e-mail at: <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Goods should be returned to: <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              The payment is refunded within 14 days of the day on which the returned goods are received.
              If the Consumer expressly requested that performance of a service (e.g. AI solutions) begin
              before the end of the withdrawal period, the Seller may deduct from the refund the
              remuneration for services actually performed up to the moment of withdrawal (Art. 35 of the
              Consumer Rights Act), and, in the case of returned goods showing signs of use beyond what is
              necessary to establish the nature and functioning of the goods —
              also an amount corresponding to the reduction in their value (Art. 34(4) of the Consumer Rights Act).
            </li>
            <li>The right to file complaints under the statutory warranty (rękojmia) and the warranty (§6) applies independently of the above provisions and is not limited by them.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Complaints and warranty", title: "Complaints", accent: "and warranty",
      body: (
        <OL>
          <li>Products are covered by the Seller’s warranty for a period of 24 months from the date of purchase.</li>
          <li>Complaints should be submitted by e-mail to: <B>kontakt@kalkmate.pl</B>, stating the order number and a description of the defect.</li>
          <li>The Seller processes complaints within 14 calendar days.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Personal data protection", title: "Data", accent: "protection",
      body: (
        <OL>
          <li>The controller of personal data is the Seller.</li>
          <li>
            Personal data are processed to fulfil orders and provide services (account, chat, AI features, referral program)
            and, to the extent described in the Privacy Policy, also for statistical and accounting purposes and, with consent,
            for marketing. Recipients include payment operators, courier companies, hosting and e-mail providers and AI model
            providers — the full list is in the <A href="/en/polityka-prywatnosci#sek-3">Privacy Policy</A>.
          </li>
          <li>The Buyer has the right to access their data, have it rectified or erased, restrict processing, data portability, to object and to withdraw consent, and to lodge a complaint with the President of the Polish Personal Data Protection Office (UODO).</li>
          <li>
            The website uses cookies and browser storage. The Microsoft Clarity analytics tool (heatmaps, session recordings)
            and remembering the traffic source are loaded only after consent is given in the cookie banner. Visit statistics
            and anonymous purchase analytics work without cookies. Details can be found in the{" "}
            <A href="/en/polityka-prywatnosci#sek-9">Privacy Policy</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "AI assistant chat", title: "Chat", accent: "with the AI assistant",
      body: (
        <OL>
          <li>
            On the kalkmate.pl website, the Seller provides a free service by electronic means:
            a chat with an assistant whose answers are generated by <B>artificial intelligence (AI)</B>.
            The assistant is not a human. It answers questions about products, orders and how the calculator works.
          </li>
          <li>
            To start a conversation, the following are required: a web browser with JavaScript enabled, providing
            an e-mail address, confirming that the user is not a bot (verification performed in the browser), and
            accepting this section. The service agreement is concluded when the conversation starts
            and terminates when it ends (the “End” button or closing the page). The user may
            stop using the chat at any time.
          </li>
          <li>
            The assistant’s answers are for information purposes only, may contain errors and do not constitute an
            offer within the meaning of the Polish Civil Code or a declaration of intent by the Seller. In the event of
            any discrepancy, these Terms of Service, the product description on the website and the information
            provided in the order confirmation are binding. The assistant has no access to orders or accounts —
            matters concerning specific orders, returns and complaints should be directed
            to kontakt@kalkmate.pl.
          </li>
          <li>
            The Seller may reply to a question from the chat by e-mail to the address provided, in particular when
            the assistant does not know the answer.
          </li>
          <li>
            It is prohibited to send in the chat any content that is unlawful, offensive or infringes the rights of
            third parties, as well as specially protected data, passwords, payment card details and the calculator’s
            AI code. The Seller may block a conversation that violates these rules and apply limits on the number of messages.
          </li>
          <li>
            The assistant may offer help on its own initiative by displaying a short message next to the chat button
            (e.g. after some time on the page or at the price list). Such a message appears no more than twice during
            a visit and does not appear again once it has been closed.
          </li>
          <li>
            The content of conversations, the e-mail address and technical information (the page from which the
            message was sent, the browser) are stored and accessible to the Seller and persons authorized by the
            Seller for the purpose of handling questions and improving customer service. If the user has consented to
            analytics cookies, the course of the visit to the website (pages visited and sections viewed) and the
            Microsoft Clarity session recording identifier are also linked to the conversation. Details, legal bases
            and the retention period (12 months from the last message) are described in the{" "}
            <A href="/en/polityka-prywatnosci#sek-3">Privacy Policy</A>.
          </li>
          <li>
            Persons under the age of 16 may use the chat with the consent of a parent or legal guardian.
          </li>
          <li>
            Complaints concerning the operation of the chat may be submitted to kontakt@kalkmate.pl. The Seller
            processes them within 14 days.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Referral program", title: "Referral", accent: "program",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Any registered user of the kalkmate.pl service with a verified e-mail address may participate in the
            referral program (the “Partner”). The Partner creates one personal referral code in the customer panel
            (4 to 16 characters: letters A–Z and digits).
          </li>
          <li>
            A Buyer who enters a referral code when placing an order receives a <B>7% discount</B>{" "}
            on the price of the products. The referral code cannot be combined with other discount coupons (the order
            form accepts one code). A Partner may not use their own code.
          </li>
          <li>
            For each paid order placed with the code, the Partner receives a commission calculated on the value of the
            products after the discount, excluding delivery costs. The commission rate depends on the Partner’s tier,
            which is determined by the number of units sold with their code before the given order:
            <TierTable
              head={["Tier", "Units sold", "Commission"]}
              rows={[
                ["Start", "0–2", "5%"],
                ["Bronze", "3–9", "7%"],
                ["Silver", "10–24", "9%"],
                ["Gold", "25–49", "11%"],
                ["Diamond", "from 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Commissions are settled in Polish zloty (PLN); the value of orders in EUR is converted at a fixed rate of PLN 4.25 per EUR 1.
            </span>
          </li>
          <li>
            A commission becomes available 30 days after the order has been paid. A commission is reversed if the
            order is cancelled, the payment is refunded or there is a payment dispute — also when it has already been
            exchanged or paid out; the Partner’s balance may then become negative and is offset against subsequent commissions.
          </li>
          <li>
            The Partner may: (a) exchange available funds for AI tokens — from PLN 10, at a rate of PLN 1 = 65,000 tokens,
            immediately; (b) withdraw them by bank transfer to a bank account — from PLN 100, only if the Partner is of
            legal age. Payouts are usually made within 7 business days. Before a payout, the Seller may
            request the data necessary for tax settlements.
          </li>
          <li>
            The following are prohibited: sending spam, impersonating KalkMate or the Seller, search engine advertising
            on keywords containing the KalkMate brand, self-referral and placing fictitious orders. In the event of
            violations, the Seller may deactivate the referral code and cancel commissions that are not due.
          </li>
          <li>
            The Seller may change the terms of the referral program with 14 days’ notice, announcing this on the website.
            Changes do not apply to commissions accrued before they take effect.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "E-mails and newsletter", title: "E-mail", accent: "messages",
      body: (
        <OL>
          <li>
            In connection with an order, account or the referral program, the Seller sends transactional and service
            messages, in particular: order and payment confirmations, shipping and delivery updates, invoices, account
            messages and important information about a product the Buyer owns. These messages are part of the service and
            contain no advertising.
          </li>
          <li>
            If an order paid by BLIK or bank transfer remains unpaid, the Seller may send one reminder with a link to complete
            the payment. If a card payment (Stripe) is started but not completed, the Seller may send one reminder (no more than
            once every 7 days to the same address). People who have not consented to receiving commercial information (point 6)
            receive the reminder without discounts or advertising. People who have given such consent may receive a reminder
            containing a personal discount code under §13(2) and — if the code is not used — one additional message shortly
            before it expires. You can opt out of such reminders via the link in the message.
          </li>
          <li>
            After an order is delivered, the Seller may send one request to leave a review (§11). You can opt out of review
            requests via the link in the message.
          </li>
          <li>
            The Seller also sends automated service messages related to an order, account or service, without advertising, in
            particular: notice that the parcel is being prepared (packed) and has been shipped, tips on setting up and using the
            device after delivery, a notice when the AI token balance on the account is low, messages about a gift card
            (§13(4)) and about a “Refer a friend” reward, and messages for participants of the referral program (§9 — e.g. sales
            summaries and reminders about a balance available for payout; partners can switch summaries off in the panel).
          </li>
          <li>
            A person who signs up via the “Notify me when available” form will receive one message when the product is available
            again. The e-mail address given in that form is used for this purpose only and is deleted after the notification is
            sent, and at the latest 180 days after signing up. Signing up is not consent to the newsletter.
          </li>
          <li>
            The newsletter (KalkMate news, promotions and coupons) is a free electronic service sent only to people who gave
            separate, voluntary consent — when registering, in the order form, in the customer panel or in a sign-up form on the
            website (confirmed via a link sent to the address given). Not giving consent does not affect the ability to place an
            order. As part of the newsletter, the Seller may also send automated commercial messages, in particular a welcome
            series (up to three messages within about 7 days of signing up), seasonal campaigns (e.g. before the matura exam or the
            start of the school year), an invitation to the “Refer a friend” programme (§13(3)) and messages with personal discount
            codes (§13(2)).
          </li>
          <li>
            A person who signs up for the newsletter via a form offering the “30 matura exam problems” material (PDF) gets access
            to it after confirming the sign-up. The material is free and consent to the newsletter is voluntary — you can download
            it and unsubscribe at any time without losing access to the downloaded file. The material is protected by copyright
            and intended solely for personal study.
          </li>
          <li>
            Consent to the newsletter can be withdrawn at any time, without giving reasons and free of charge — via the
            “unsubscribe” link in every message, in the customer panel or by writing to kontakt@kalkmate.pl. The newsletter
            service agreement terminates when consent is withdrawn.
          </li>
          <li>
            Receiving e-mails requires an active e-mail address and an e-mail client or browser. Complaints about the
            newsletter can be sent to kontakt@kalkmate.pl; the Seller handles them within 14 days. Data processing is described
            in the <A href="/en/polityka-prywatnosci#sek-3">Privacy Policy</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Customer reviews", title: "Customer", accent: "reviews",
      body: (
        <OL>
          <li>
            The website shows reviews from two sources: (a) reviews collected in the kalkmate.pl shop — the review form is
            available only via a personal link e-mailed to the Buyer after a paid order is delivered (link valid for 60 days,
            one review per order), which lets the Seller verify that the author bought and received the product; (b) earlier
            customer reviews collected by the Seller before the shop launched (review form and the Allegro marketplace),
            published only with their authors’ consent.
          </li>
          <li>
            The “verified purchase” badge is given only to reviews from source (a) and to those reviews from source (b) for
            which the Seller confirmed the purchase. Reviews without the badge have not been verified as purchases. On
            non-Polish versions of the website the review text may be a machine translation — it is then labelled and the
            original is available.
          </li>
          <li>
            A review from source (a) contains a rating of 1–5 stars, optional text (up to 1000 characters) and a signature (up
            to 40 characters, e.g. first name and last-name initial). It is published only with the author’s consent given in
            the form, together with the signature, rating and date.
          </li>
          <li>
            The Seller does not change the content of reviews and does not grant discounts, tokens or other benefits for
            leaving them. The Seller may refuse to publish or remove a review that: does not concern the product or purchase,
            contains unlawful, offensive or vulgar content, personal data of other people, advertising or links, or infringes
            third-party rights.
          </li>
          <li>
            The overall product rating (average and number of reviews) is calculated from source (a) reviews once there are at
            least five; until then — from source (b) reviews.
          </li>
          <li>The author may request removal of their review at any time by writing to kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Informational content and use", title: "Informational", accent: "content",
      body: (
        <OL>
          <li>
            Content published on the website, in particular blog posts (kalkmate.pl/blog), the help page and FAQ, is for
            information and educational purposes only. The Seller tries to keep it current and correct but does not guarantee
            that it is complete or fit for a particular purpose; in exam matters, announcements of the Polish Central
            Examination Board (CKE) and the relevant examination authorities prevail.
          </li>
          <li>
            Solutions generated by the AI features (calculator, AI Chat, website chat) are produced automatically by
            artificial intelligence models and may contain errors. They support learning — the user should verify them. The
            Seller does not guarantee any particular results in learning, tests or exams, including the matura.
          </li>
          <li>
            <B>KalkMate is not permitted for use in the matura, exams, tests or quizzes.</B> Bringing and using electronic
            devices (including calculators with wireless connectivity and a camera) during an exam is prohibited by CKE rules
            and announcements (and by the rules of other examination authorities) and may result in the exam being annulled.
            The device is intended for studying at home. The user is responsible for using the device in breach of exam rules
            or school regulations.
          </li>
          <li>
            The website content (texts, photos, graphics, blog posts) is protected by copyright. It may be used within the
            limits of permitted use, including quoting excerpts with the source given; any other use requires the Seller’s consent.
          </li>
          <li>
            <B>The KalkMate mobile app</B> (iOS and Android) is a free add-on to the calculator. It connects to the
            calculator over Bluetooth after pairing with the code shown on the calculator’s screen and lets you: send tasks
            over the phone’s internet connection when the calculator has no Wi-Fi (“Internet via phone”), change the
            calculator’s settings, view the history, notes and tests, edit notes and update the calculator’s software. You
            need a phone with Bluetooth Low Energy, the app from the App Store or Google Play (whose terms also apply) and a
            calculator with software that supports Bluetooth. The calculator works fully without the app (over Wi-Fi); the
            Seller may develop and change the app’s features.
          </li>
          <li>
            With “Internet via phone” the app only forwards encrypted data between the calculator and the KalkMate server,
            without access to its content (data processing — Privacy Policy, point 3.19). AI features work under the same
            rules as over Wi-Fi (including charging AI tokens to the account). Data is sent over the phone’s internet
            connection — any data charges from the mobile operator are borne by the user under their tariff (a task with a
            photo is usually a few hundred KB, a software update a few MB).
          </li>
          <li>
            A software update via the phone must always be confirmed on the calculator; the calculator installs only
            software signed by the Seller and checks the battery level before installing. If you choose the “beta” update
            channel in the calculator’s settings, you receive test versions that may contain bugs; you can return to the
            stable channel at any time.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Discount codes, referrals and gift cards", title: "Discount codes", accent: "and gift cards",
      body: (
        <OL>
          <li>
            <B>Discount codes — general rules.</B> A discount code is entered in the order form before payment. One code may be
            used per order (a discount code, partner code, referral code or gift card). The discount applies to the price of the
            products, not to shipping costs. Codes cannot be exchanged for cash or any other benefit; the terms of a particular
            code (discount, validity, number of uses, any link to an e-mail address) are stated in the message or notice in which
            the code was provided. The discount is applied if the code is valid when the payment is started.
          </li>
          <li>
            <B>Personal codes in messages.</B> Personal discount codes (e.g. in a reminder about an unfinished payment — §10(2),
            or in the newsletter welcome series — §10(6)) are sent only to people who have consented to receiving commercial
            information by electronic means. The code in an unfinished-payment reminder reduces the price by 5%, is valid for
            4 days from sending (the exact date and time of expiry are stated in the message), can be used once and is{" "}
            <B>linked to the e-mail address</B> it was sent to — it only works for an order placed with that address. The Seller
            sends no more than one such code to the same e-mail address within 30 days. Receiving a code is not guaranteed and
            there is no claim to be issued one.
          </li>
          <li>
            <B>“Refer a friend” programme.</B> A customer with an account and a paid order receives a personal referral code
            (shown in the customer panel; an invitation by e-mail is sent only with consent to commercial information). The
            referred person who enters the code or uses the referral link gets 5% off their first purchase in the shop. The
            referrer receives a reward of 500,000 AI tokens credited to their account balance once the referred person’s order
            has been paid, 14 days have passed since payment and the order has not been cancelled or returned in that time
            (including by withdrawal from the contract or a complaint). There is no reward for referring oneself (an order from
            the referrer’s account or e-mail address) or if the referred person has bought before. Tokens cannot be exchanged for
            cash. The “Refer a friend” programme is separate from the referral (partner) program in §9.
          </li>
          <li>
            <B>Gift cards.</B> A gift card can be bought at kalkmate.pl/karta-podarunkowa for a chosen amount (from PLN 50 to
            PLN 2,000), paid in Polish złoty. The buyer gives the recipient’s name and e-mail address, an optional message and the
            sending date (no later than 365 days after purchase). Once payment is received, the buyer gets a confirmation with the
            card code, and the recipient gets a message with the code on the chosen day (at around 9:00 Polish time). The card is
            valid for 12 months from the day it is sent to the recipient (the date is stated in the message), can be used once and
            serves as payment for an order in the kalkmate.pl shop paid in PLN. If the card value exceeds the order price, the
            surplus is forfeited (the payment operator’s minimum amount of PLN 2 remains to be paid). The card cannot be exchanged
            for cash and any unused value is not refunded after expiry. A buyer who is a consumer may withdraw from the gift card
            purchase within 14 days of purchase if the card has not been used — the Seller then refunds the amount paid and
            cancels the card. The buyer is responsible for the correctness of the recipient’s e-mail address.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Final provisions", title: "Final", accent: "provisions",
      body: (
        <OL>
          <li>In matters not regulated by these Terms of Service, the provisions of the Polish Civil Code, the Consumer Rights Act and the Act on Providing Services by Electronic Means apply.</li>
          <li>
            The Seller may amend these Terms of Service for important reasons (e.g. changes in the law, changes to payment or
            delivery methods, new services). Amendments take effect on the date of their publication on the website; users with
            an account or using continuing services (e.g. the newsletter) are informed by e-mail. Contracts concluded before an
            amendment takes effect are governed by the Terms of Service in the version in force on the date of conclusion.
          </li>
          <li>
            Disputes with businesses are settled by the court having jurisdiction over the Seller’s registered office. Disputes
            with consumers are settled by the court having jurisdiction under general rules; this does not deprive consumers of
            the protection afforded by the mandatory provisions of the law of their country of habitual residence. Consumers may
            also use out-of-court complaint and redress procedures, e.g. consumer ombudsmen or consumer organisations.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Change history", title: "Change", accent: "history",
      body: (
        <>
          <P>Version of the Terms of Service of 21 December 2026. Previous changes:</P>
          <OL>
            <li><B>2026-12-21</B> — §12 KalkMate mobile app (Bluetooth, “Internet via phone”, updates via the phone, beta channel).</li>
            <li><B>2026-12-19</B> — §10 automated messages (service and marketing), unfinished-payment reminder with a discount code for people who have consented, “Notify me when available”, the “30 matura exam problems” material; new §13 (discount codes, “Refer a friend” programme, gift cards); former §13–14 are now §14–15.</li>
            <li><B>2026-12-14</B> — §3 Stripe/Klarna payments and cancellation of unpaid orders; §4 international shipping and customs; §7 updated data protection rules; new §10 (e-mails and newsletter), §11 (customer reviews), §12 (informational content, blog, ban on use in exams); §13 rules for amendments and court jurisdiction for consumers.</li>
            <li><B>2026-10-28</B> — §9 referral program.</li>
            <li><B>2026-01-01</B> — first version of the Terms of Service.</li>
          </OL>
          <P>Earlier versions are available from the Seller on request (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Thank you for your trust and for buying KalkMate. If you have any questions about your order,
      a return or a complaint — we are at hand at kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "Effective from · 2026-12-21 · version 2026-12-21 (§12 KalkMate mobile app; change history in §15)",
  otherDocLabel: "→ Privacy Policy",
  homeLabel: "← Home page",
};

export default doc;
