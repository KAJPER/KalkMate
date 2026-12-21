import { A, B, Callout, CalloutP, CompanyBox, OL, P, TierTable, type LegalDoc } from "@/components/legal/LegalPage";

// Regulamin sklepu — tlumaczenie francuskie pl.tsx. Wiazaca jest wersja polska.
const doc: LegalDoc = {
  metaTitle: "Conditions générales de vente : commandes, retours et garantie | KalkMate",
  metaDescription:
    "CGV de la boutique KalkMate : commandes, paiements (Przelewy24, carte), livraison (InPost gratuite en Pologne), droit de rétractation et exception pour l’appareil personnalisé, garantie de 24 mois et chat avec l’assistant IA.",
  badge: "Conforme à la loi polonaise relative aux droits des consommateurs",
  dateLabel: "En vigueur depuis · 2026-12-21",
  eyebrow: "[ cgv ] · 15 sections",
  h1: "Conditions générales",
  h1Accent: "de vente",
  intro: "Règles relatives aux commandes, aux paiements, à la livraison, aux retours et aux réclamations dans la boutique en ligne kalkmate.pl.",
  bindingNote: (
    <>
      Cette traduction est fournie uniquement à titre informatif. Seule la version polonaise des présentes
      CGV fait foi : en cas de divergence entre les deux textes, la{" "}
      <A href="/regulamin">version polonaise</A> prévaut.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Dispositions générales", title: "Dispositions", accent: "générales",
      body: (
        <>
          <P>
            Les présentes conditions générales de vente définissent les règles de vente des produits dans la
            boutique en ligne accessible à l’adresse kalkmate.pl, exploitée par <B>Kacper Popko</B>{" "}
            exerçant une activité commerciale sous la raison sociale <B>KAJPA Kacper Popko</B>,
            ci-après dénommé « le Vendeur ».
          </P>
          <CompanyBox
            rows={[
              { label: "N° fiscal (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Siège social", value: "ul. Zastawie I 37, 16-070 Choroszcz", wide: true },
            ]}
          />
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Commandes", title: "Commandes", accent: "",
      body: (
        <OL>
          <li>Les commandes sont acceptées via le site internet kalkmate.pl 24 heures sur 24, 7 jours sur 7.</li>
          <li>Passer une commande vaut acceptation des présentes conditions générales de vente.</li>
          <li>Après avoir passé commande, l’Acheteur reçoit une confirmation à l’adresse e-mail indiquée.</li>
          <li>Le Vendeur se réserve le droit de refuser l’exécution d’une commande dans des cas justifiés.</li>
        </OL>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Prix et paiements", title: "Prix", accent: "et paiements",
      body: (
        <OL>
          <li>Tous les prix indiqués sur le site sont des prix TTC (TVA incluse).</li>
          <li>Les paiements sont traités par le service Przelewy24 (PayPro SA, ul. Kanclerska 15, 60-327 Poznań).</li>
          <li>Moyens de paiement disponibles : carte de paiement, BLIK, virement bancaire et autres moyens proposés par le service Przelewy24.</li>
          <li>
            Les paiements des commandes internationales (en EUR) et des packs de tokens IA peuvent être traités par Stripe
            (Stripe Payments Europe Ltd., Irlande) — par carte de paiement ou par un autre moyen affiché dans le formulaire de
            paiement (p. ex. Klarna). Pour le paiement différé Klarna, les conditions de Klarna s’appliquent également.
          </li>
          <li>
            Une commande payable par BLIK ou par virement qui n’est pas payée dans les 30 jours suivant sa passation est
            annulée automatiquement. Auparavant, le Vendeur peut envoyer un rappel de paiement (voir §10).
          </li>
        </OL>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Exécution et livraison", title: "Exécution", accent: "et livraison",
      body: (
        <OL>
          <li>Le produit KalkMate est fabriqué sur commande ; il s’agit d’une production propre du Vendeur.</li>
          <li>Le délai d’exécution est de 4 semaines maximum à compter de l’encaissement du paiement. Le délai d’exécution standard est de 1 à 2 semaines.</li>
          <li>La livraison en Pologne est assurée par InPost (consigne automatique Paczkomat). Frais de livraison en Pologne : 0 PLN.</li>
          <li>Livraison à l’étranger (pays de l’UE) : 20 EUR. Livraison hors UE : 35 EUR. Les colis internationaux sont livrés à l’adresse indiquée par un transporteur choisi par le Vendeur (p. ex. DPD, UPS, GLS).</li>
          <li>
            Les colis à destination de pays situés hors de l’Union européenne font l’objet d’un dédouanement dans le pays du
            destinataire. Le Vendeur transmet au transporteur et aux autorités douanières les données et documents nécessaires
            au dédouanement. Le prix du produit et les frais de livraison n’incluent pas les droits et taxes à l’importation du
            pays du destinataire. Les droits de douane, les taxes à l’importation (p. ex. la TVA à l’importation) ainsi que les
            frais du transporteur ou de dédouanement sont à la charge de l’Acheteur — leur montant et les seuils d’exonération
            dépendent du droit du pays du destinataire et sont perçus par le transporteur ou le bureau de douane lors de la
            livraison. Avant l’achat, l’Acheteur peut demander au Vendeur une estimation des frais pour son pays.
          </li>
          <li>L’Acheteur reçoit le numéro de suivi du colis après son expédition.</li>
        </OL>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Droit de rétractation", title: "Droit", accent: "de rétractation",
      body: (
        <>
          <P>
            Le Consommateur a le droit de se rétracter d’un contrat conclu à distance dans un délai de 14 jours
            calendaires sans avoir à motiver sa décision, sous réserve de l’exception décrite ci-dessous.
          </P>
          <Callout title="Exception — appareil personnalisé sur commande">
            <CalloutP>
              Chaque exemplaire de l’appareil KalkMate est personnalisé individuellement à la demande du
              Consommateur avant l’expédition : (a) le code de déverrouillage des fonctions IA choisi par le
              Consommateur dans le formulaire de commande y est enregistré et (b) le prénom/pseudo indiqué par
              le Consommateur est imprimé sur l’étiquette de l’exemplaire concerné. Conformément à{" "}
              <B>l’article 38, point 3, de la loi polonaise du 30 mai 2014 relative aux droits des consommateurs</B>,
              le droit de rétractation ne s’applique pas aux biens fabriqués selon les spécifications du
              consommateur ou servant à satisfaire ses besoins individualisés. Cette information ainsi que
              l’exigence d’un consentement distinct sont présentées au Consommateur avant la conclusion du
              contrat, dans le formulaire de commande.
            </CalloutP>
            <CalloutP className="mt-3">
              Cette exception <B>ne s’applique pas</B> aux achats de packs
              (recharges) de tokens IA, pour lesquels le droit de rétractation s’applique selon les règles générales.
            </CalloutP>
          </Callout>
          <div className="mt-6">
            <P>
              Les paragraphes ci-dessous concernent les cas dans lesquels le droit de rétractation s’applique
              (c’est-à-dire les achats autres que l’appareil KalkMate personnalisé) :
            </P>
          </div>
          <OL>
            <li>Le délai de rétractation expire 14 jours après le jour où le Consommateur a pris possession du bien.</li>
            <li>Pour exercer son droit de rétractation, le Consommateur doit informer le Vendeur de sa décision par e-mail à l’adresse : <B>kontakt@kalkmate.pl</B>.</li>
            <li>
              Le bien doit être retourné à l’adresse : <B>KalkMate, ul. Zastawie I 37, 16-070 Choroszcz</B>.
              Le remboursement intervient dans un délai de 14 jours maximum à compter de la réception du bien retourné.
              Si le Consommateur a expressément demandé que l’exécution du service (p. ex. les solutions IA) commence
              avant l’expiration du délai de rétractation, le Vendeur est en droit de déduire du montant remboursé
              la rémunération des services effectivement fournis jusqu’au moment de la rétractation (article 35 de la
              loi polonaise relative aux droits des consommateurs) et, dans le cas d’un bien retourné présentant des
              traces d’utilisation allant au-delà de ce qui est nécessaire pour établir la nature et le fonctionnement
              du bien, également un montant correspondant à la diminution de sa valeur (article 34, paragraphe 4, de la
              loi polonaise relative aux droits des consommateurs).
            </li>
            <li>Le droit de réclamation au titre de la garantie légale (rękojmia) et de la garantie commerciale (§6) s’applique indépendamment des dispositions ci-dessus et n’est pas limité par celles-ci.</li>
          </OL>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Réclamations et garantie", title: "Réclamations", accent: "et garantie",
      body: (
        <OL>
          <li>Les produits sont couverts par une garantie du Vendeur d’une durée de 24 mois à compter de la date d’achat.</li>
          <li>Les réclamations doivent être adressées par e-mail à l’adresse : <B>kontakt@kalkmate.pl</B>, en indiquant le numéro de commande et la description du défaut.</li>
          <li>Le Vendeur traite les réclamations dans un délai de 14 jours calendaires maximum.</li>
        </OL>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Protection des données personnelles", title: "Protection", accent: "des données",
      body: (
        <OL>
          <li>Le responsable du traitement des données personnelles est le Vendeur.</li>
          <li>
            Les données personnelles sont traitées aux fins de l’exécution des commandes et de la fourniture des services
            (compte, chat, fonctions IA, programme de parrainage) et, dans la mesure décrite dans la Politique de
            confidentialité, également à des fins statistiques et comptables et, avec consentement, à des fins de marketing.
            Les destinataires comprennent notamment les opérateurs de paiement, les sociétés de transport, les prestataires
            d’hébergement et d’e-mail ainsi que les fournisseurs de modèles d’IA — la liste complète figure dans la{" "}
            <A href="/fr/polityka-prywatnosci#sek-3">Politique de confidentialité</A>.
          </li>
          <li>L’Acheteur dispose d’un droit d’accès à ses données, de rectification, d’effacement, de limitation du traitement, de portabilité, d’opposition et de retrait du consentement, ainsi que du droit d’introduire une réclamation auprès du Président de l’Office polonais de protection des données personnelles (UODO).</li>
          <li>
            Le site utilise des cookies et le stockage du navigateur. L’outil d’analyse Microsoft Clarity (cartes de
            chaleur, enregistrements de sessions) et la mémorisation de la source de trafic ne sont chargés qu’après
            consentement donné dans le bandeau cookies. Les statistiques de visites et l’analyse anonyme des achats
            fonctionnent sans cookies. Les détails figurent dans la{" "}
            <A href="/fr/polityka-prywatnosci#sek-9">Politique de confidentialité</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Chat avec l’assistant IA", title: "Chat", accent: "avec l’assistant IA",
      body: (
        <OL>
          <li>
            Sur le site kalkmate.pl, le Vendeur met à disposition un service gratuit fourni par voie électronique :
            un chat avec un assistant dont les réponses sont générées par une <B>intelligence artificielle (IA)</B>.
            L’assistant n’est pas un être humain. Il répond aux questions concernant les produits, les commandes et le fonctionnement de la calculatrice.
          </li>
          <li>
            Pour démarrer une conversation, il faut : un navigateur internet avec JavaScript activé, indiquer une
            adresse e-mail, confirmer que l’utilisateur n’est pas un robot (vérification effectuée dans le navigateur)
            et accepter le présent article. Le contrat de fourniture du service est conclu au moment où la conversation
            commence et prend fin au moment où elle se termine (bouton « Terminer » ou fermeture de la page).
            L’utilisateur peut cesser d’utiliser le chat à tout moment.
          </li>
          <li>
            Les réponses de l’assistant ont un caractère purement informatif, peuvent contenir des erreurs et ne
            constituent ni une offre au sens du Code civil polonais, ni une déclaration de volonté du Vendeur. En cas
            de divergence, les présentes conditions générales de vente, la description du produit sur le site et les
            informations communiquées dans la confirmation de commande font foi. L’assistant n’a accès ni aux commandes
            ni aux comptes — les questions relatives à des commandes, retours et réclamations particuliers doivent être
            adressées à kontakt@kalkmate.pl.
          </li>
          <li>
            Le Vendeur peut répondre à une question posée dans le chat par un e-mail envoyé à l’adresse indiquée,
            notamment lorsque l’assistant ne connaît pas la réponse.
          </li>
          <li>
            Il est interdit d’envoyer dans le chat des contenus illicites, injurieux ou portant atteinte aux droits de
            tiers, ainsi que des données particulièrement protégées, des mots de passe, des données de cartes de paiement
            et le code IA de la calculatrice. Le Vendeur peut bloquer une conversation qui enfreint ces règles et
            appliquer des limites au nombre de messages.
          </li>
          <li>
            L’assistant peut proposer de lui-même son aide en affichant un court message à côté du bouton du chat
            (p. ex. après un certain temps passé sur le site ou au niveau de la grille tarifaire). Ce message s’affiche
            au maximum deux fois au cours d’une visite et ne réapparaît pas après avoir été fermé.
          </li>
          <li>
            Le contenu des conversations, l’adresse e-mail et les informations techniques (page depuis laquelle le
            message a été envoyé, navigateur) sont enregistrés et accessibles au Vendeur ainsi qu’aux personnes qu’il
            a autorisées, afin de traiter les questions et d’améliorer le service client. Si l’utilisateur a consenti
            aux cookies analytiques, le déroulement de la visite sur le site (pages consultées et sections vues) ainsi
            que l’identifiant de l’enregistrement de session dans Microsoft Clarity sont également associés à la
            conversation. Les détails, les bases juridiques et la durée de conservation (12 mois à compter du dernier
            message) sont décrits dans la{" "}
            <A href="/fr/polityka-prywatnosci#sek-3">Politique de confidentialité</A>.
          </li>
          <li>
            Les personnes âgées de moins de 16 ans peuvent utiliser le chat avec l’accord d’un parent ou d’un tuteur légal.
          </li>
          <li>
            Les réclamations relatives au fonctionnement du chat peuvent être adressées à kontakt@kalkmate.pl. Le Vendeur
            les traite dans un délai de 14 jours.
          </li>
        </OL>
      ),
    },
    {
      // Zewnetrzne linki (panel klienta) uzywaja #program-partnerski.
      id: "sek-9", eyebrow: "09", short: "Programme de parrainage", title: "Programme", accent: "de parrainage",
      wrapperId: "program-partnerski",
      body: (
        <OL>
          <li>
            Peut participer au programme de parrainage (« Partenaire ») tout utilisateur enregistré du site kalkmate.pl
            dont l’adresse e-mail a été confirmée. Le Partenaire crée dans l’espace client un seul code partenaire
            personnel (de 4 à 16 caractères : lettres A–Z et chiffres).
          </li>
          <li>
            L’Acheteur qui saisit un code partenaire lors de la commande bénéficie d’une <B>remise de 7%</B>{" "}
            sur le prix des produits. Le code partenaire n’est pas cumulable avec d’autres coupons de réduction (le
            formulaire de commande n’accepte qu’un seul code). Le Partenaire ne peut pas utiliser son propre code.
          </li>
          <li>
            Pour chaque commande payée avec le code, le Partenaire perçoit une commission calculée sur la valeur des
            produits après remise, hors frais de livraison. Le taux de commission dépend du niveau du Partenaire,
            déterminé en fonction du nombre d’unités vendues avec son code avant la commande concernée :
            <TierTable
              head={["Niveau", "Unités vendues", "Commission"]}
              rows={[
                ["Départ", "0–2", "5%"],
                ["Bronze", "3–9", "7%"],
                ["Argent", "10–24", "9%"],
                ["Or", "25–49", "11%"],
                ["Diamant", "dès 50", "13%"],
              ]}
            />
            <span className="block mt-3">
              Les commissions sont décomptées en zlotys (PLN) ; la valeur des commandes en EUR est convertie au taux fixe de 4,25 PLN pour 1 EUR.
            </span>
          </li>
          <li>
            La commission devient disponible 30 jours après le paiement de la commande. La commission est annulée en
            cas d’annulation de la commande, de remboursement du paiement ou de litige relatif au paiement — y compris
            lorsqu’elle a déjà été échangée ou versée ; le solde du Partenaire peut alors devenir négatif et il est
            compensé par les commissions suivantes.
          </li>
          <li>
            Le Partenaire peut utiliser les fonds disponibles pour : (a) les échanger contre des tokens IA — à partir de
            10 PLN, au taux de 1 PLN = 65 000 tokens, immédiatement ; (b) les retirer par virement sur un compte
            bancaire — à partir de 100 PLN, uniquement si le Partenaire est majeur. Le virement est généralement
            effectué sous 7 jours ouvrés. Avant le versement, le Vendeur peut demander les données nécessaires aux
            obligations fiscales.
          </li>
          <li>
            Sont interdits : l’envoi de spam, l’usurpation de l’identité de KalkMate ou du Vendeur, les annonces sur
            les moteurs de recherche portant sur des mots-clés contenant la marque KalkMate, l’auto-parrainage ainsi que
            la passation de commandes fictives. En cas d’infraction, le Vendeur peut désactiver le code partenaire et
            annuler les commissions indues.
          </li>
          <li>
            Le Vendeur peut modifier les conditions du programme de parrainage moyennant un préavis de 14 jours, en en
            informant sur le site. Les modifications ne s’appliquent pas aux commissions acquises avant leur entrée en vigueur.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-11", eyebrow: "10", short: "E-mails et newsletter", title: "Messages", accent: "e-mail",
      body: (
        <OL>
          <li>
            Dans le cadre d’une commande, d’un compte ou du programme de parrainage, le Vendeur envoie des messages
            transactionnels et de service, notamment : confirmations de commande et de paiement, informations sur
            l’expédition et la livraison, factures, messages relatifs au compte et informations importantes concernant un
            produit possédé par l’Acheteur. Ces messages font partie du service et ne contiennent pas de publicité.
          </li>
          <li>
            Si une commande payable par BLIK ou par virement reste impayée, le Vendeur peut envoyer un rappel contenant un lien
            permettant de finaliser le paiement. Si un paiement par carte (Stripe) est commencé mais non finalisé, le Vendeur
            peut envoyer un rappel (au maximum une fois tous les 7 jours à la même adresse). Les personnes qui n’ont pas consenti
            à recevoir des informations commerciales (point 6) reçoivent le rappel sans remise ni publicité. Les personnes ayant
            donné ce consentement peuvent recevoir un rappel contenant un code de réduction personnel conformément au §13,
            point 2, et — si le code n’est pas utilisé — un message supplémentaire peu avant son expiration. Il est possible de
            se désabonner de ces rappels via le lien figurant dans le message.
          </li>
          <li>
            Après la livraison d’une commande, le Vendeur peut envoyer une demande d’avis (§11). Il est possible de se
            désabonner des demandes d’avis via le lien figurant dans le message.
          </li>
          <li>
            Le Vendeur envoie également des messages de service automatiques liés à une commande, à un compte ou à un service,
            sans publicité, notamment : l’information que le colis est en préparation (emballage) et qu’il a été expédié, des
            conseils de configuration et d’utilisation de l’appareil après la livraison, une information lorsque le solde de
            tokens IA du compte est faible, des messages concernant une carte cadeau (§13, point 4) et une récompense
            « Parrainez un ami », ainsi que des messages destinés aux participants du programme de parrainage (§9 — p. ex.
            récapitulatifs des ventes et rappels concernant un solde disponible pour versement ; les partenaires peuvent
            désactiver les récapitulatifs dans l’espace client).
          </li>
          <li>
            La personne qui s’inscrit via le formulaire « Prévenez-moi quand disponible » reçoit un message unique lorsque le
            produit est à nouveau disponible. L’adresse e-mail indiquée dans ce formulaire est utilisée uniquement à cette fin
            et est supprimée après l’envoi de la notification, et au plus tard 180 jours après l’inscription. L’inscription ne
            vaut pas consentement à la newsletter.
          </li>
          <li>
            La newsletter (actualités KalkMate, promotions et coupons) est un service électronique gratuit envoyé uniquement aux
            personnes ayant donné un consentement distinct et volontaire — lors de l’inscription, dans le formulaire de commande,
            dans l’espace client ou dans un formulaire d’inscription sur le site (confirmé via un lien envoyé à l’adresse
            indiquée). L’absence de consentement n’affecte pas la possibilité de passer commande. Dans le cadre de la newsletter,
            le Vendeur peut également envoyer des messages commerciaux automatiques, notamment une série de bienvenue (jusqu’à
            trois messages dans les 7 jours environ suivant l’inscription), des campagnes saisonnières (p. ex. avant le
            baccalauréat polonais — la matura — ou la rentrée scolaire), une invitation au programme « Parrainez un ami »
            (§13, point 3) et des messages contenant des codes de réduction personnels (§13, point 2).
          </li>
          <li>
            La personne qui s’inscrit à la newsletter via un formulaire proposant le document « 30 exercices de la matura »
            (PDF) y a accès après avoir confirmé son inscription. Le document est gratuit et le consentement à la newsletter est
            volontaire — il est possible de le télécharger et de se désabonner à tout moment sans perdre l’accès au fichier
            téléchargé. Le document est protégé par le droit d’auteur et destiné exclusivement à un usage d’étude personnel.
          </li>
          <li>
            Le consentement à la newsletter peut être retiré à tout moment, sans motif et gratuitement — via le lien « se
            désabonner » présent dans chaque message, dans l’espace client ou en écrivant à kontakt@kalkmate.pl. Le contrat de
            fourniture du service de newsletter prend fin au moment du retrait du consentement.
          </li>
          <li>
            La réception des e-mails nécessite une adresse e-mail active ainsi qu’un logiciel de messagerie ou un navigateur.
            Les réclamations relatives à la newsletter peuvent être adressées à kontakt@kalkmate.pl ; le Vendeur les traite dans
            un délai de 14 jours. Le traitement des données est décrit dans la{" "}
            <A href="/fr/polityka-prywatnosci#sek-3">Politique de confidentialité</A>.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-12", eyebrow: "11", short: "Avis des clients", title: "Avis", accent: "des clients",
      body: (
        <OL>
          <li>
            Le site présente des avis provenant de deux sources : (a) les avis recueillis dans la boutique kalkmate.pl — le
            formulaire d’avis est accessible uniquement via un lien personnel envoyé par e-mail à l’Acheteur après la livraison
            d’une commande payée (lien valable 60 jours, un avis par commande), ce qui permet au Vendeur de vérifier que
            l’auteur a acheté et reçu le produit ; (b) les avis antérieurs de clients recueillis par le Vendeur avant le
            lancement de la boutique (formulaire d’avis et place de marché Allegro), publiés uniquement avec le consentement de
            leurs auteurs.
          </li>
          <li>
            La mention « achat vérifié » est attribuée uniquement aux avis de la source (a) ainsi qu’aux avis de la source (b)
            pour lesquels le Vendeur a confirmé l’achat. Les avis sans cette mention n’ont pas été vérifiés quant à l’achat. Sur
            les versions non polonaises du site, le texte de l’avis peut être une traduction automatique — il est alors signalé
            comme tel et l’original est disponible.
          </li>
          <li>
            Un avis de la source (a) comprend une note de 1 à 5 étoiles, un texte facultatif (jusqu’à 1000 caractères) et une
            signature (jusqu’à 40 caractères, p. ex. prénom et initiale du nom). Il est publié uniquement avec le consentement
            de l’auteur donné dans le formulaire, accompagné de la signature, de la note et de la date.
          </li>
          <li>
            Le Vendeur ne modifie pas le contenu des avis et n’accorde ni remise, ni tokens, ni autre avantage en contrepartie
            de leur dépôt. Le Vendeur peut refuser de publier ou supprimer un avis qui : ne concerne pas le produit ou l’achat,
            contient des contenus illicites, injurieux ou vulgaires, des données personnelles d’autres personnes, de la
            publicité ou des liens, ou porte atteinte aux droits de tiers.
          </li>
          <li>
            La note globale du produit (moyenne et nombre d’avis) est calculée à partir des avis de la source (a) dès qu’il y en
            a au moins cinq ; jusque-là — à partir des avis de la source (b).
          </li>
          <li>L’auteur peut à tout moment demander la suppression de son avis en écrivant à kontakt@kalkmate.pl.</li>
        </OL>
      ),
    },
    {
      id: "sek-13", eyebrow: "12", short: "Contenus informatifs et règles d’utilisation", title: "Contenus", accent: "informatifs",
      body: (
        <OL>
          <li>
            Les contenus publiés sur le site, notamment les articles du blog (kalkmate.pl/blog), la page d’aide et la FAQ, ont
            un caractère purement informatif et éducatif. Le Vendeur s’efforce de les maintenir à jour et exacts, mais ne
            garantit ni leur exhaustivité ni leur adéquation à un usage particulier ; en matière d’examens, les communications
            de la Commission centrale des examens polonaise (CKE) et des autorités d’examen compétentes prévalent.
          </li>
          <li>
            Les solutions générées par les fonctions IA (calculatrice, Chat IA, chat sur le site) sont produites
            automatiquement par des modèles d’intelligence artificielle et peuvent contenir des erreurs. Elles servent de
            soutien à l’apprentissage — l’utilisateur doit les vérifier. Le Vendeur ne garantit aucun résultat particulier en
            matière d’apprentissage, de contrôles ou d’examens, y compris la matura.
          </li>
          <li>
            <B>KalkMate n’est pas autorisé lors de la matura, des examens, des contrôles ou des interrogations.</B> Apporter et
            utiliser des appareils électroniques (y compris des calculatrices dotées d’une connexion sans fil et d’une caméra)
            pendant un examen est interdit par les règles et communications de la CKE (ainsi que par les règles d’autres
            autorités d’examen) et peut entraîner l’annulation de l’examen. L’appareil est destiné à l’étude à domicile.
            L’utilisateur est responsable de toute utilisation de l’appareil contraire aux règles d’examen ou au règlement de
            l’établissement scolaire.
          </li>
          <li>
            Les contenus du site (textes, photos, graphismes, articles du blog) sont protégés par le droit d’auteur. Ils peuvent
            être utilisés dans les limites de l’usage autorisé par la loi, y compris la citation d’extraits avec indication de
            la source ; toute autre utilisation requiert l’accord du Vendeur.
          </li>
          <li>
            <B>L’application mobile KalkMate</B> (iOS et Android) est un complément gratuit de la calculatrice. Elle
            se connecte à la calculatrice via Bluetooth après appairage avec le code affiché sur l’écran de la
            calculatrice et permet : d’envoyer des exercices via la connexion internet du téléphone lorsque la
            calculatrice n’a pas de Wi-Fi (« Internet via le téléphone »), de modifier les réglages de la
            calculatrice, de consulter l’historique, les notes et les contrôles, de modifier les notes et de mettre à
            jour le logiciel de la calculatrice. Il faut un téléphone doté de Bluetooth Low Energy, l’application
            téléchargée depuis l’App Store ou Google Play (dont les conditions s’appliquent également) et une
            calculatrice dont le logiciel prend en charge le Bluetooth. La calculatrice fonctionne pleinement sans
            l’application (en Wi-Fi) ; le Vendeur peut développer et modifier les fonctionnalités de l’application.
          </li>
          <li>
            Avec « Internet via le téléphone », l’application se contente de transmettre des données chiffrées entre
            la calculatrice et le serveur KalkMate, sans accès à leur contenu (traitement des données — Politique de
            confidentialité, point 3.19). Les fonctions IA fonctionnent selon les mêmes règles qu’en Wi-Fi (y compris
            le décompte des tokens IA du compte). Les données transitent par la connexion internet du téléphone — les
            éventuels frais de données de l’opérateur mobile sont à la charge de l’utilisateur selon son forfait (un
            exercice avec photo représente généralement quelques centaines de Ko, une mise à jour du logiciel quelques
            Mo).
          </li>
          <li>
            Une mise à jour du logiciel via le téléphone doit toujours être confirmée sur la calculatrice ; la
            calculatrice n’installe que des logiciels signés par le Vendeur et vérifie le niveau de la batterie avant
            l’installation. Si l’utilisateur choisit le canal de mise à jour « bêta » dans les réglages de la
            calculatrice, il reçoit des versions de test susceptibles de contenir des bugs ; il peut revenir à tout
            moment au canal stable.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-promocje", eyebrow: "13", short: "Codes de réduction, parrainage et cartes cadeaux", title: "Codes de réduction", accent: "et cartes cadeaux",
      body: (
        <OL>
          <li>
            <B>Codes de réduction — règles générales.</B> Le code de réduction se saisit dans le formulaire de commande avant le
            paiement. Un seul code peut être utilisé par commande (code de réduction, code partenaire, code de parrainage ou
            carte cadeau). La remise s’applique au prix des produits, et non aux frais de livraison. Les codes ne peuvent être
            échangés contre de l’argent ni contre aucune autre prestation ; les conditions d’un code donné (montant de la remise,
            durée de validité, nombre d’utilisations, éventuel rattachement à une adresse e-mail) sont indiquées dans le message
            ou l’annonce par lequel le code a été communiqué. La remise est appliquée si le code est valable au moment où le
            paiement est engagé.
          </li>
          <li>
            <B>Codes personnels dans les messages.</B> Les codes de réduction personnels (p. ex. dans un rappel concernant un
            paiement non finalisé — §10, point 2, ou dans la série de bienvenue de la newsletter — §10, point 6) sont envoyés
            uniquement aux personnes ayant consenti à recevoir des informations commerciales par voie électronique. Le code
            figurant dans un rappel de paiement non finalisé réduit le prix de 5 %, est valable 4 jours à compter de son envoi
            (la date et l’heure exactes d’expiration sont indiquées dans le message), est à usage unique et est{" "}
            <B>rattaché à l’adresse e-mail</B> à laquelle il a été envoyé — il ne fonctionne que pour une commande passée avec
            cette adresse. Le Vendeur n’envoie pas plus d’un tel code à la même adresse e-mail sur une période de 30 jours.
            L’obtention d’un code n’est pas garantie et ne donne lieu à aucun droit à sa délivrance.
          </li>
          <li>
            <B>Programme « Parrainez un ami ».</B> Le client disposant d’un compte et d’une commande payée reçoit un code de
            parrainage personnel (visible dans l’espace client ; l’invitation par e-mail n’est envoyée qu’avec le consentement
            aux informations commerciales). La personne parrainée qui saisit le code ou utilise le lien de parrainage bénéficie
            d’une remise de 5 % sur son premier achat dans la boutique. Le parrain reçoit une récompense de 500 000 tokens IA
            crédités sur le solde de son compte lorsque la commande de la personne parrainée a été payée, que 14 jours se sont
            écoulés depuis le paiement et que la commande n’a pas été annulée ni retournée pendant ce délai (y compris par
            rétractation ou réclamation). Aucune récompense n’est accordée pour un auto-parrainage (commande passée depuis le
            compte ou avec l’adresse e-mail du parrain) ni lorsque la personne parrainée a déjà effectué un achat auparavant.
            Les tokens ne peuvent pas être échangés contre de l’argent. Le programme « Parrainez un ami » est distinct du
            programme de parrainage (partenaires) visé au §9.
          </li>
          <li>
            <B>Cartes cadeaux.</B> Une carte cadeau peut être achetée sur kalkmate.pl/karta-podarunkowa pour un montant au choix
            (de 50 PLN à 2 000 PLN), payable en zlotys. L’acheteur indique le prénom et l’adresse e-mail du bénéficiaire, un
            message facultatif et la date d’envoi (au plus tard 365 jours après l’achat). Après encaissement du paiement,
            l’acheteur reçoit une confirmation avec le code de la carte, et le bénéficiaire reçoit un message contenant le code
            le jour choisi (vers 9h00, heure polonaise). La carte est valable 12 mois à compter du jour de son envoi au
            bénéficiaire (la date est indiquée dans le message), est à usage unique et sert au paiement d’une commande dans la
            boutique kalkmate.pl réglée en PLN. Si la valeur de la carte dépasse le prix de la commande, l’excédent est perdu
            (le montant minimal de l’opérateur de paiement, soit 2 PLN, reste à payer). La carte ne peut pas être échangée
            contre de l’argent et la valeur non utilisée n’est pas remboursée après expiration. L’acheteur ayant la qualité de
            consommateur peut se rétracter de l’achat de la carte dans un délai de 14 jours à compter de l’achat si la carte
            n’a pas été utilisée — le Vendeur rembourse alors le montant payé et annule la carte. L’acheteur est responsable
            de l’exactitude de l’adresse e-mail du bénéficiaire.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-10", eyebrow: "14", short: "Dispositions finales", title: "Dispositions", accent: "finales",
      body: (
        <OL>
          <li>Pour toute question non régie par les présentes conditions générales de vente, les dispositions du Code civil polonais, de la loi polonaise relative aux droits des consommateurs et de la loi polonaise relative à la fourniture de services par voie électronique s’appliquent.</li>
          <li>
            Le Vendeur peut modifier les présentes conditions générales de vente pour des motifs importants (p. ex. évolution
            de la législation, modification des moyens de paiement ou de livraison, nouveaux services). Les modifications
            entrent en vigueur le jour de leur publication sur le site ; les utilisateurs disposant d’un compte ou utilisant
            des services continus (p. ex. la newsletter) en sont informés par e-mail. Les contrats conclus avant l’entrée en
            vigueur d’une modification sont régis par les conditions générales de vente dans leur version en vigueur à la date
            de leur conclusion.
          </li>
          <li>
            Les litiges avec des professionnels sont tranchés par le tribunal compétent du lieu du siège du Vendeur. Les
            litiges avec des consommateurs sont tranchés par le tribunal compétent selon les règles générales ; cela ne prive
            pas le consommateur de la protection que lui accordent les dispositions impératives du droit du pays de sa
            résidence habituelle. Le consommateur peut également recourir à des modes extrajudiciaires de traitement des
            réclamations et de règlement des litiges, p. ex. aux médiateurs de la consommation ou aux associations de
            consommateurs.
          </li>
        </OL>
      ),
    },
    {
      id: "sek-14", eyebrow: "15", short: "Historique des modifications", title: "Historique", accent: "des modifications",
      body: (
        <>
          <P>Version des conditions générales de vente du 21 décembre 2026. Modifications antérieures :</P>
          <OL>
            <li><B>2026-12-21</B> — §12 application mobile KalkMate (Bluetooth, « Internet via le téléphone », mises à jour via le téléphone, canal bêta).</li>
            <li><B>2026-12-19</B> — §10 messages automatiques (de service et marketing), rappel de paiement non finalisé avec code de réduction pour les personnes ayant donné leur consentement, « Prévenez-moi quand disponible », document « 30 exercices de la matura » ; nouveau §13 (codes de réduction, programme « Parrainez un ami », cartes cadeaux) ; les anciens §13–14 deviennent les §14–15.</li>
            <li><B>2026-12-14</B> — §3 paiements Stripe/Klarna et annulation des commandes impayées ; §4 expéditions internationales et douane ; §7 mise à jour des règles de protection des données ; nouveaux §10 (e-mails et newsletter), §11 (avis des clients), §12 (contenus informatifs, blog, interdiction d’utilisation lors des examens) ; §13 règles de modification et juridiction compétente pour les consommateurs.</li>
            <li><B>2026-10-28</B> — §9 programme de parrainage.</li>
            <li><B>2026-01-01</B> — première version des conditions générales de vente.</li>
          </OL>
          <P>Les versions antérieures sont disponibles sur demande auprès du Vendeur (kontakt@kalkmate.pl).</P>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Merci de votre confiance et de votre achat d’un KalkMate. Pour toute question concernant une commande,
      un retour ou une réclamation, nous restons à votre disposition à l’adresse kontakt@kalkmate.pl.
    </>
  ),
  footerNote: "En vigueur depuis · 2026-12-21 · version 2026-12-21 (§12 application mobile KalkMate ; historique des modifications au §15)",
  otherDocLabel: "→ Politique de confidentialité",
  homeLabel: "← Accueil",
};

export default doc;
