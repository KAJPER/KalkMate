import { A, B, BasisTable, CompanyBox, DataTable, Gap, InfoBox, Mono, P, SubH, UL, ULWide, type LegalDoc } from "@/components/legal/LegalPage";

// Polityka prywatnosci — tlumaczenie francuskie pl.tsx. Wiazaca jest wersja polska.
// Wypozyczenie i weryfikacja Didit (pkt 3.7-3.8 w PL) sa tylko w Polsce — tu odsylacz.
const doc: LegalDoc = {
  metaTitle: "Politique de confidentialité : RGPD et cookies | KalkMate",
  metaDescription:
    "Comment KalkMate protège vos données : ce que nous collectons et pourquoi, combien de temps nous les conservons, statistiques sans cookies, Microsoft Clarity, newsletter, chat avec l’IA et vos droits au titre du RGPD.",
  badge: "RGPD · conforme au règlement (UE) 2016/679",
  dateLabel: "Mise à jour · 2026-12-22",
  eyebrow: "[ confidentialité ] · 14 sections",
  h1: "Politique",
  h1Accent: "de confidentialité",
  intro: "Quelles données nous collectons, pourquoi nous les traitons, qui y a accès et comment vous pouvez exercer vos droits. Conformément au RGPD.",
  bindingNote: (
    <>
      Cette traduction est fournie uniquement à titre informatif. Seule la version polonaise de la présente
      politique de confidentialité fait foi : en cas de divergence entre les deux textes, la{" "}
      <A href="/polityka-prywatnosci">version polonaise</A> prévaut.
    </>
  ),
  sections: [
    {
      id: "sek-1", eyebrow: "01", short: "Dispositions générales", title: "Dispositions", accent: "générales",
      body: (
        <>
          <P>
            La présente Politique de confidentialité définit les règles de traitement et de protection des données
            personnelles des Utilisateurs du site KalkMate.pl (ci-après : « le Site »), y compris la boutique en ligne,
            l’espace client, l’assistant du chat, le blog et les services accessibles depuis la calculatrice KalkMate
            (ensemble : « les Services »).
          </P>
          <Gap>
            <P>
              Le Responsable du traitement attache une importance particulière au respect de la vie privée des
              Utilisateurs et à la sécurité de leurs données personnelles. Les données personnelles sont traitées
              conformément au Règlement (UE) 2016/679 du Parlement européen et du Conseil du 27 avril 2016
              (RGPD) ainsi qu’aux dispositions du droit polonais, y compris la loi polonaise du 12 juillet 2024 sur les
              communications électroniques (en ce qui concerne les cookies et le marketing électronique).
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-2", eyebrow: "02", short: "Responsable du traitement", title: "Responsable", accent: "du traitement",
      body: (
        <>
          <P>
            Le responsable du traitement des données personnelles collectées via le Site est <B>Kacper Popko</B>, exerçant
            une activité commerciale sous la raison sociale <B>KAJPA Kacper Popko</B> (ci-après : « le Responsable du
            traitement ») :
          </P>
          <CompanyBox
            rows={[
              { label: "N° fiscal (NIP)", value: "9662222951", mono: true },
              { label: "REGON", value: "545011444", mono: true },
              { label: "Siège social", value: "ul. Zastawie I 37, 16-070 Choroszcz, Pologne" },
              { label: "Nom abrégé", value: "KAJPA", mono: true },
              { label: "E-mail", value: <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A> },
              { label: "Téléphone", value: <A href="tel:+48600580888">+48 600 580 888</A>, mono: true },
            ]}
          />
          <Gap size={5}>
            <P>
              Le Responsable du traitement n’a pas désigné de délégué à la protection des données. Vous pouvez le contacter
              pour toute question relative au traitement des données personnelles :
            </P>
          </Gap>
          <UL>
            <li>par e-mail : <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>par téléphone : <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li>via le formulaire de contact disponible sur le site.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-3", eyebrow: "03", short: "Données collectées", title: "Données", accent: "collectées",
      body: (
        <>
          <P>
            Nous traitons les catégories de données décrites ci-dessous. Les finalités, les bases juridiques et les durées de
            conservation sont récapitulées aux sections 4 et 5, et les destinataires à la section 6.
          </P>

          <SubH>3.1. Données que vous fournissez (commande, compte, contact)</SubH>
          <UL>
            <li>nom et prénom, adresse e-mail, numéro de téléphone,</li>
            <li>l’adresse du point de retrait InPost (consigne automatique Paczkomat) ou — pour une expédition à l’étranger — l’adresse de livraison (rue, code postal, ville, pays),</li>
            <li>la personnalisation de votre exemplaire : le code de déverrouillage IA que vous avez choisi et le prénom ou pseudo imprimé sur l’étiquette de l’appareil,</li>
            <li>un code de réduction ou un code partenaire utilisé dans la commande,</li>
            <li>
              lors de la création d’un compte : adresse e-mail, mot de passe (nous ne conservons que son empreinte bcrypt),
              éventuellement votre nom ; en cas de connexion avec Google — l’adresse e-mail, le nom et la photo de profil
              transmis par Google,
            </li>
            <li>les contenus enregistrés dans votre compte : notes et contrôles synchronisés avec la calculatrice, conversations AI Chat dans l’espace client (y compris les images jointes), le modèle d’IA et la langue choisis,</li>
            <li>le contenu de votre correspondance avec nous (e-mail, formulaire de contact, réclamation).</li>
          </UL>

          <SubH>3.2. Statistiques de visites (sans cookies)</SubH>
          <P>Lors de l’affichage d’une page, votre navigateur envoie un court message à notre serveur. Nous enregistrons :</P>
          <UL>
            <li>une empreinte de l’adresse IP — 16 caractères d’un hachage SHA-256 avec clé secrète ; l’adresse IP elle-même n’est pas enregistrée,</li>
            <li>des informations sur le navigateur (user-agent), l’adresse de la page consultée (sans les paramètres contenant des jetons ou des données de paiement) et le domaine,</li>
            <li>
              pour la première page d’une visite : la page de provenance (referrer), les paramètres de campagne figurant dans
              l’adresse (<Mono>utm_source</Mono>, <Mono>utm_medium</Mono>, <Mono>utm_campaign</Mono>) et le fait que l’adresse
              contenait ou non un identifiant de clic publicitaire (p. ex. <Mono>gclid</Mono>, <Mono>fbclid</Mono> — la valeur
              elle-même n’est pas enregistrée) ; nous en déduisons la source du trafic (moteur de recherche, publicité, réseaux
              sociaux, e-mail, chat IA, lien partenaire, accès direct).
            </li>
          </UL>
          <P>
            Ce mécanisme n’enregistre ni ne lit rien sur votre appareil. Si votre navigateur envoie le signal « Do Not
            Track », les visites ne sont pas enregistrées. L’empreinte IP est une donnée pseudonymisée — nous la traitons
            comme une donnée personnelle. Nous conservons ces données pendant 180 jours.
          </P>

          <SubH>3.3. Analyse anonyme des achats</SubH>
          <P>
            Pour comprendre à quelle étape les clients abandonnent un achat, nous comptabilisons des événements anonymes :
            affichage de la page d’accueil, consultation de la section d’achat, profondeur de défilement (25/50/75/100 %),
            sections vues, clics sur des boutons identifiés, questions de la FAQ ouvertes, ouverture et envoi du formulaire de
            commande, modification de la quantité ou du pays, résultat de la vérification d’un code de réduction (sans le code
            lui-même), type d’erreur du formulaire, fermeture de la fenêtre de commande, début du paiement et résultat du retour depuis la passerelle de paiement (payé / en attente / erreur). Avec chaque
            événement, nous enregistrons uniquement : la langue de la page, le type d’appareil (téléphone/ordinateur), le pays
            de livraison choisi dans le formulaire, le prestataire de paiement, le temps approximatif écoulé depuis le
            chargement de la page, le canal de trafic, le nom de la campagne et son support (<Mono>utm_campaign</Mono>, <Mono>utm_medium</Mono>).
          </P>
          <P>
            Nous n’enregistrons ni adresse IP, ni user-agent, ni aucun identifiant de personne, d’appareil ou de session, ni
            les données des formulaires, ni cookies — les événements d’une même personne ne peuvent pas être reliés entre eux.
            Ces données ne permettent pas de vous identifier ; elles sont donc collectées indépendamment de votre choix dans le
            bandeau cookies. Elles sont supprimées automatiquement après 395 jours (13 mois).
          </P>

          <SubH>3.4. Source de la commande</SubH>
          <P>
            Lorsque vous passez une commande, nous enregistrons comment vous nous avez trouvés — la première et la dernière
            visite (canal, source, support, campagne, première page consultée, date). Si vous avez consenti aux cookies
            analytiques, votre navigateur mémorise ces informations (clé <Mono>km-attr</Mono>, jusqu’à 90 jours) et les envoie
            avec la commande. Sans ce consentement, rien n’est enregistré sur votre appareil, et nous déterminons la source en
            comparant l’empreinte IP de la commande avec les statistiques de visites des 30 derniers jours (point 3.2). Nous
            conservons la source avec les données de la commande et l’utilisons uniquement pour évaluer les canaux de vente et
            pour les décomptes du programme de parrainage — et non à des fins publicitaires ou de profilage.
          </P>

          <SubH>3.5. Données transactionnelles</SubH>
          <UL>
            <li>historique des commandes, état d’exécution, numéros d’envoi et état du suivi,</li>
            <li>
              données de paiement — traitées par Przelewy24 (BLIK, virement, carte) et Stripe (cartes et autres moyens affichés
              dans le formulaire de paiement, p. ex. Klarna — pour les commandes internationales et les packs de tokens IA) ;
              nous ne recevons ni ne conservons jamais les numéros complets des cartes de paiement,
            </li>
            <li>factures et tickets de caisse,</li>
            <li>informations sur le solde, les achats et les activations de tokens IA (y compris les codes de licence fournis dans la boîte et activés).</li>
          </UL>
          <P>
            Après un achat réussi, une fenêtre « Avis clients Google » peut s’afficher, vous demandant si vous souhaitez
            recevoir de Google une enquête sur votre achat. Pour l’afficher, nous transmettons au script de Google votre adresse
            e-mail, le numéro de commande, le pays de livraison et la date de livraison prévue. Google n’envoie l’enquête que si
            vous l’acceptez dans cette fenêtre ; à partir de ce moment, Google traite les données en tant que responsable du
            traitement indépendant, conformément aux{" "}
            <A href="https://policies.google.com/privacy">règles de confidentialité de Google</A>.
          </P>

          <SubH>3.6. Chat avec l’assistant IA sur le site</SubH>
          <P>Lorsque vous démarrez une conversation dans la fenêtre de chat du site (CGV §8), nous traitons :</P>
          <UL>
            <li>l’adresse e-mail indiquée au début de la conversation,</li>
            <li>le contenu de vos messages et des réponses de l’assistant, avec la date et l’heure,</li>
            <li>l’adresse de la page depuis laquelle le message a été envoyé, la langue de la page et des informations sur le navigateur (user-agent),</li>
            <li>
              <B>uniquement si vous avez consenti aux cookies analytiques</B> : le déroulement de votre visite sur le site
              (pages consultées et sections vues, avec l’heure) ainsi qu’un identifiant de la conversation ajouté à
              l’enregistrement de session dans Microsoft Clarity — cela nous permet de voir ce que vous cherchiez et de mieux
              vous répondre. Sans ce consentement, le déroulement de la visite n’est pas collecté.
            </li>
          </UL>
          <P>
            La vérification « Je ne suis pas un robot » effectue un calcul dans votre navigateur — elle ne fait appel à aucun
            service tiers et n’enregistre pas de cookies. La conversation (sans votre adresse e-mail) est transmise au
            fournisseur du modèle d’IA — Anthropic (Claude), avec OpenRouter comme solution de secours (voir section 6) —
            uniquement afin de générer la réponse.
          </P>

          <SubH>3.7. Photos d’exercices et solutions de la calculatrice KalkMate</SubH>
          <P>
            Lorsque vous résolvez un exercice avec une calculatrice KalkMate associée à votre compte, la calculatrice envoie à
            notre serveur une photo de l’exercice prise avec la caméra intégrée (fichier JPEG) ou le texte de l’exercice saisi
            au clavier. Nous traitons :
          </P>
          <UL>
            <li>la photo de l’exercice ou le texte saisi ainsi que la solution générée, avec la date et l’heure,</li>
            <li>les paramètres de la calculatrice utilisés (langue de la réponse, niveau de détail),</li>
            <li>le lien avec votre compte — la photo et la solution sont rattachées au compte auquel la calculatrice était associée au moment de l’envoi de l’exercice,</li>
            <li>l’identifiant de la calculatrice (Device ID), la version de son micrologiciel, la dernière adresse IP depuis laquelle elle s’est connectée au serveur et un journal technique des événements de l’appareil (p. ex. redémarrages, erreurs Wi-Fi ; seules les entrées les plus récentes sont conservées).</li>
          </UL>
          <P>
            La photo sert à résoudre l’exercice, mais elle peut contenir fortuitement des données personnelles — p. ex. votre
            écriture manuscrite, un nom sur une fiche d’exercices ou des données d’autres personnes.{" "}
            <B>Merci de ne photographier que l’énoncé de l’exercice</B> — sans noms, signatures, documents ni autres données
            personnelles.
          </P>
          <P>
            Nous transmettons la photo (ou le texte de l’exercice) via OpenRouter, Inc. (États-Unis) au fournisseur du modèle
            d’IA — par défaut Google (Gemini) ou, si un autre modèle a été choisi dans l’espace client, au fournisseur de ce
            modèle (voir sections 6 et 7) — uniquement afin de générer la solution. Nous n’ajoutons à la requête ni votre
            adresse e-mail, ni votre nom, ni l’identifiant de la calculatrice. Ce traitement fait partie du service que vous
            demandez (art. 6, par. 1, point b), du RGPD). Nous n’utilisons pas les photos d’exercices ni les solutions pour
            entraîner des modèles d’IA.
          </P>
          <P>
            Les photos sont conservées sur notre serveur. Vous pouvez les consulter avec l’historique de vos exercices dans
            l’espace client, et les personnes habilitées du côté du Responsable du traitement peuvent les consulter dans le
            panneau d’administration — uniquement pour diagnostiquer des erreurs, traiter vos demandes et prévenir les abus
            (intérêt légitime, art. 6, par. 1, point f), du RGPD). Les photos sont supprimées automatiquement 180 jours après
            leur prise, ou plus tôt lors de la suppression de votre compte. L’historique des exercices et des solutions est
            conservé pendant toute la durée d’existence du compte et supprimé avec celui-ci. Vous pouvez demander une
            suppression anticipée en écrivant à <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>
          <P>
            Une calculatrice peut être transférée vers un autre compte au maximum une fois tous les 30 jours. Pour faire respecter cette règle et empêcher le contournement des limites, nous enregistrons avec la calculatrice l’identifiant du dernier compte auquel elle a été associée et la date du dernier changement de compte, y compris après sa dissociation (intérêt légitime, art. 6, par. 1, point f), du RGPD). L’identifiant est supprimé automatiquement 30 jours après la dissociation et la date 30 jours après le changement de compte. Si vous supprimez votre compte, l’identifiant disparaît immédiatement et seule la date est conservée jusqu’à la fin de ce délai. Vous pouvez vous opposer à ce traitement en écrivant à{" "}
            <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.
          </P>

          <SubH>3.8. Aide à distance sur la calculatrice</SubH>
          <P>
            Si vous activez vous-même l’« Aide à distance » sur la calculatrice (Paramètres → WiFi et compte), nous transmettons
            pendant la session l’image en direct de l’écran de la calculatrice au panneau d’administration, et une personne du
            support peut appuyer sur les touches à distance. Un repère est visible dans le coin de l’écran pendant toute la
            session ; la session expire automatiquement. L’image de l’écran n’est pas archivée — chaque nouvelle image remplace
            la précédente.
          </P>

          <SubH>3.9. Newsletter et consentement marketing</SubH>
          <P>
            Nous envoyons la newsletter (actualités, promotions et coupons) uniquement aux personnes qui ont coché le
            consentement volontaire — lors de l’inscription, dans le formulaire de commande ou dans l’espace client. À titre de
            preuve du consentement, nous conservons : l’adresse e-mail, la date, l’endroit où le consentement a été donné, le
            texte du consentement et l’adresse IP (pas d’adresse IP pour les commandes passées sans compte). Lors de l’envoi,
            nous utilisons également votre nom et votre langue, et les liens de la newsletter comportent un marqueur de
            campagne (<Mono>utm_source=newsletter</Mono>) afin que nous puissions voir le nombre total de visites issues d’un
            numéro. Nous ne suivons pas l’ouverture des e-mails.
          </P>
          <P>
            Vous pouvez également vous inscrire à la newsletter via un formulaire sur le site (p. ex. un formulaire proposant
            le PDF gratuit « 30 exercices de la matura »). Vous confirmez une telle inscription via un lien envoyé à l’adresse
            indiquée (jusqu’à la confirmation, nous conservons l’adresse, la langue, la source de l’inscription et l’adresse
            IP — sans confirmation, pendant environ 7 jours) ; le consentement n’est enregistré qu’après confirmation. Vous
            recevez le document après la confirmation, et le désabonnement ne vous retire pas le fichier téléchargé.
          </P>
          <P>
            Dans le cadre du consentement marketing, nous envoyons également des messages automatiques : une série de bienvenue
            (jusqu’à trois messages dans les 7 jours environ suivant l’inscription), des campagnes saisonnières (p. ex. avant la
            matura ou la rentrée scolaire), une invitation au programme « Parrainez un ami » et des messages contenant des codes
            de réduction personnels. Un code personnel est enregistré dans notre base de données avec l’adresse e-mail à
            laquelle il est rattaché (le code ne fonctionne que pour une commande passée avec cette adresse), sa date
            d’expiration et le message dont il provient. Les liens de ces messages comportent un marqueur du type de message
            (<Mono>utm_source=email&amp;utm_medium=flow</Mono>) afin que nous puissions voir le nombre total de visites et de
            commandes issues d’un message.
          </P>
          <P>
            Vous pouvez retirer votre consentement à tout moment — via le lien « se désabonner » présent dans chaque message ou
            dans l’espace client. Sans consentement, nous n’envoyons que des messages de service (point 3.15), sans contenu
            publicitaire.
          </P>

          <SubH>3.10. Rappels de paiement</SubH>
          <UL>
            <li>
              <B>Commandes payables par BLIK ou virement (Przelewy24)</B> restées impayées : un rappel par e-mail avec un lien
              permettant de finaliser le paiement (quelques heures après la commande). Les commandes impayées sont annulées
              automatiquement après 30 jours.
            </li>
            <li>
              <B>Paiements par carte (Stripe)</B> — si vous commencez un paiement sans le finaliser, nous enregistrons votre
              adresse e-mail, votre nom, votre langue, votre pays, le montant et le récapitulatif du panier, et nous envoyons{" "}
              <B>un seul</B> rappel (2 à 48 heures plus tard, au maximum un tous les 7 jours). Si vous n’avez pas de
              consentement marketing actif (point 3.9), le rappel ne contient ni remise ni publicité (base : intérêt légitime).
              Si vous en avez un, le rappel peut contenir un code personnel de 5 % — valable 4 jours, à usage unique, rattaché à
              votre adresse e-mail (au maximum un tel code tous les 30 jours) — et, si le code reste inutilisé, un message peu
              avant son expiration (base : consentement). Le message contient un lien « se désabonner » ; nous mémorisons le
              désabonnement (adresse e-mail uniquement) afin de ne plus jamais vous relancer. Les enregistrements des paiements
              abandonnés sont supprimés après 30 jours.
            </li>
          </UL>

          <SubH>3.11. Demandes d’avis et publication des avis</SubH>
          <P>
            5 à 14 jours après la livraison d’une commande payée, nous pouvons envoyer une demande d’avis (au maximum une fois
            tous les 60 jours par adresse ; nous ne sollicitons pas les adresses désabonnées de la newsletter). Si vous laissez
            un avis, nous conservons la note, le texte, la signature (p. ex. « Jean D. »), la langue et la date. Nous publions
            l’avis sur le site (avec la signature, la note et la date) uniquement avec le consentement que vous cochez dans le
            formulaire d’avis et après avoir vérifié sa conformité avec les CGV. Via le formulaire de la boutique, seules les
            personnes ayant acheté et reçu le produit peuvent laisser un avis (lien issu de la commande). Nous publions
            également des avis antérieurs de clients recueillis avant le lancement de la boutique (formulaire d’avis, Allegro)
            — avec le prénom et l’initiale du nom, la localité, la note et la date, uniquement avec le consentement de leurs
            auteurs (CGV §11).
          </P>

          <SubH>3.12. Programme de parrainage</SubH>
          <P>
            Si vous participez au programme de parrainage (CGV §9), nous traitons votre code partenaire, les commandes passées
            avec votre code (sans les données des acheteurs — vous ne voyez que leur nombre et leur valeur), les commissions et
            — pour les versements — le nom du titulaire du compte, le numéro de compte bancaire (IBAN) et les données
            nécessaires aux obligations fiscales. Un code partenaire issu d’un lien de parrainage (<Mono>?ref=</Mono>) est
            mémorisé par votre navigateur jusqu’à 30 jours afin que la remise s’applique lors de la commande (section 9).
          </P>

          <SubH>3.13. Correspondance et service client</SubH>
          <P>
            Les messages envoyés à <Mono>kontakt@kalkmate.pl</Mono> ou via le formulaire de contact sont conservés dans notre
            messagerie. Pour répondre plus rapidement, nous pouvons préparer un <B>projet</B> de réponse à l’aide d’un modèle
            d’IA (Anthropic — Claude, avec OpenRouter comme solution de secours), en lui transmettant le message et les données
            de vos commandes nécessaires à la réponse. Une personne lit, corrige et envoie toujours le projet — l’IA n’envoie
            jamais de messages d’elle-même et ne prend aucune décision concernant votre dossier.
          </P>

          <SubH>3.14. Expéditions internationales et douane</SubH>
          <P>
            Pour les envois à l’étranger, nous transmettons au transporteur le nom du destinataire, l’adresse de livraison, le
            téléphone et l’e-mail (voir section 6). Pour les envois hors de l’Union européenne, le transporteur et les autorités
            douanières du pays de destination reçoivent également les documents douaniers (description et valeur de la
            marchandise, données du destinataire) — cela est nécessaire à l’exécution du contrat.
          </P>

          <SubH>3.15. Messages automatiques et journal des envois</SubH>
          <P>
            Certains messages sont envoyés automatiquement lorsqu’un événement donné se produit. <B>Messages de service</B>{" "}
            (sans publicité, pour l’exécution du contrat ou sur la base de notre intérêt légitime à prendre soin des clients) :
            information que le colis est en préparation (emballage) et a été expédié, conseils de configuration et
            d’utilisation de la calculatrice après la livraison, information lorsque le solde de tokens IA de votre compte est
            faible (au maximum une fois tous les 30 jours), messages concernant une carte cadeau et une récompense « Parrainez
            un ami », ainsi que messages destinés aux partenaires du programme de parrainage (récapitulatifs des ventes, rappels
            concernant un solde disponible pour versement — les récapitulatifs peuvent être désactivés dans l’espace client).{" "}
            <B>Messages marketing</B> (série de bienvenue, campagnes saisonnières, invitation « Parrainez un ami », codes de
            réduction personnels) : envoyés uniquement en cas de consentement actif (point 3.9).
          </P>
          <P>
            Chaque envoi est consigné dans un journal : adresse e-mail, type de message, identifiant de l’événement (p. ex.
            numéro de commande), langue, statut et date. Le journal garantit que le même message n’est pas envoyé deux fois,
            nous permet de démontrer qu’un message marketing a été envoyé avec un consentement valable et sert au décompte des
            envois. Nous ne suivons pas l’ouverture des e-mails (pas de pixels de suivi).
          </P>

          <SubH>3.16. Notification de disponibilité</SubH>
          <P>
            Si vous vous inscrivez via le formulaire « Prévenez-moi quand disponible », nous conservons votre adresse e-mail, le
            produit, la langue et la date d’inscription uniquement afin d’envoyer un message unique lorsque le produit est de
            nouveau en vente (base : art. 6, par. 1, point b), du RGPD — service fourni à votre demande). L’inscription ne vaut
            pas consentement à la newsletter. Nous supprimons l’adresse après l’envoi de la notification, et au plus tard 180
            jours après l’inscription ; plus tôt sur demande.
          </P>

          <SubH>3.17. Cartes cadeaux</SubH>
          <P>
            Lors de l’achat d’une carte cadeau, nous traitons le nom et l’adresse e-mail de l’acheteur, le nom et l’adresse
            e-mail du bénéficiaire, le message personnel, la valeur de la carte, la date d’envoi choisie, les données de
            paiement et le code de la carte. L’adresse du bénéficiaire sert uniquement à lui envoyer la carte le jour choisi
            (et les éventuels messages de service concernant cette carte) — elle n’est pas ajoutée à la newsletter. En
            communiquant les données du bénéficiaire, l’acheteur devrait l’en informer ; le bénéficiaire peut exercer ses
            droits à tout moment (section 8).
          </P>

          <SubH>3.18. Programme « Parrainez un ami »</SubH>
          <P>
            Le client disposant d’un compte et d’une commande payée reçoit un code de parrainage personnel. Lorsqu’une personne
            commande avec ce code, nous enregistrons le lien : code, numéro de commande, compte ou adresse e-mail de la personne
            parrainée, nombre de tokens et statut de la récompense (en attente / accordée / annulée). Nous vérifions que la
            personne parrainée achète pour la première fois et qu’il ne s’agit pas d’un auto-parrainage. Dans l’espace client,
            le parrain ne voit que le nombre de parrainages et de récompenses — sans les données des personnes parrainées.
            Base : art. 6, par. 1, point b), du RGPD (conditions du programme, CGV §13).
          </P>
          <P>
            La location de la calculatrice et la vérification d’identité pour la location sans caution ne sont proposées
            qu’en Pologne et sont décrites dans la <A href="/polityka-prywatnosci#sek-3">version polonaise</A> de la présente
            politique.
          </P>
          <SubH>3.19. Application mobile KalkMate (Bluetooth)</SubH>
          <P>
            L’application mobile KalkMate (iOS et Android) se connecte à votre calculatrice via Bluetooth Low Energy.
            Elle permet à la calculatrice d’envoyer des exercices via la connexion internet du téléphone lorsqu’elle
            n’a pas de Wi-Fi (« Internet via le téléphone »), et vous permet de modifier les réglages de la
            calculatrice, de consulter l’historique, les notes et les contrôles qui y sont enregistrés, de modifier
            les notes et de mettre à jour le logiciel de la calculatrice. Les fonctions Bluetooth fonctionnent sans
            compte ni connexion ; la connexion à votre compte KalkMate dans l’application est facultative (voir
            ci-dessous).
          </P>
          <UL>
            <li>
              <B>Appairage.</B> Le téléphone se connecte uniquement à la calculatrice avec laquelle il a été appairé à
              l’aide du code affiché sur l’écran de la calculatrice (vous activez le mode d’appairage dans le menu de
              la calculatrice). La connexion Bluetooth est chiffrée. La calculatrice mémorise au maximum 3 téléphones
              appairés ; vous pouvez les supprimer sur la calculatrice, et une réinitialisation d’usine les supprime
              tous.
            </li>
            <li>
              <B>Internet via le téléphone — sans accès au contenu.</B> La calculatrice chiffre sa connexion à notre
              serveur (TLS) sur tout le trajet, de la calculatrice jusqu’au serveur. L’application ne transmet que des
              données chiffrées et uniquement vers les serveurs KalkMate (<Mono>api.kalkmate.pl</Mono>, <Mono>ca.kalkmate.pl</Mono>, <Mono>kalkmate.pl</Mono>)
              — ni l’application ni le téléphone n’ont accès au contenu de l’exercice, à la photo, à la solution ou
              aux identifiants de la calculatrice, et ils ne les conservent pas. L’exercice est traité exactement
              comme via le Wi-Fi (point 3.7).
            </li>
            <li>
              <B>Ce que nous enregistrons sur le serveur.</B> Pour un exercice envoyé via le téléphone, nous
              enregistrons en outre qu’il est passé par l’application, ainsi que la plateforme et la version de
              l’application (p. ex. <Mono>ios/1.0.0</Mono>), avec l’identifiant de la calculatrice. La dernière
              adresse IP de la calculatrice est alors celle du réseau utilisé par le téléphone. Cela sert aux
              statistiques, au diagnostic des erreurs et à la prévention des abus (limites de requêtes). Lors d’une
              mise à jour du logiciel, l’application télécharge le fichier directement depuis notre serveur à l’aide
              d’un ticket valable 24 heures émis pour votre calculatrice — le serveur voit alors l’adresse IP du
              téléphone et l’identifiant de la calculatrice figurant dans le ticket.
            </li>
            <li>
              <B>Ce qui reste sur le téléphone.</B> Uniquement les données nécessaires pour se reconnecter : les clés
              d’appairage Bluetooth (gérées par le système du téléphone), l’identifiant et le nom de la calculatrice
              et — si vous le choisissez — le code IA dans le stockage protégé du système (trousseau iOS / Android
              Keystore), déverrouillé par biométrie ou par le code du téléphone et exclu des sauvegardes.
              L’application se contente d’afficher l’historique, les notes et les contrôles en les lisant depuis la
              calculatrice et ne les enregistre pas sur le téléphone. Le fichier de mise à jour est conservé
              temporairement et supprimé après l’installation, au plus tard après 7 jours. L’application ne contient
              ni publicité ni outils d’analyse.
            </li>
            <li>
              <B>Compte KalkMate dans l’application (iOS, facultatif).</B> Vous pouvez vous connecter dans
              l’application au même compte que sur kalkmate.pl — avec votre adresse e-mail et votre mot de passe ou
              avec « Se connecter avec Apple » — et aussi créer un compte, réinitialiser votre mot de passe (nous
              envoyons le lien par e-mail) et <B>supprimer votre compte directement dans l’application</B> (même
              portée que dans l’espace client, section 8). Une fois que vous êtes connecté, l’application télécharge
              depuis notre serveur et affiche les données de votre compte : profil, commandes et statut de
              l’expédition, calculatrices associées, solde et historique des tokens IA, historique des solutions,
              notes et contrôles, votre code « Parrainez un ami », données du programme de parrainage et réglages des
              notifications par e-mail — comme l’espace client web, sans les enregistrer durablement sur le téléphone.
              Avec « Se connecter avec Apple », nous recevons d’Apple l’identifiant de votre compte Apple (associé à
              votre compte KalkMate), votre adresse e-mail et — uniquement lors de la première connexion et si vous le
              partagez — votre nom ; si vous choisissez « Masquer mon adresse e-mail », nous ne recevons que l’adresse
              relais d’Apple (<Mono>…@privaterelay.appleid.com</Mono>), à laquelle nous envoyons les messages relatifs
              au compte. Nous n’associons Apple à un compte existant que lorsqu’Apple confirme l’adresse e-mail. Après
              la connexion, l’application conserve un jeton de session (aléatoire, valable jusqu’à 60 jours,
              renouvelé) dans le trousseau iOS, uniquement sur cet appareil et sans copie dans iCloud ; sur le
              serveur, nous ne conservons que son empreinte, le nom de l’appareil et l’heure de la dernière
              utilisation. La déconnexion, la modification ou la réinitialisation du mot de passe ou la suppression du
              compte invalident la session. Lors de la suppression du compte, nous révoquons également l’accès « Se
              connecter avec Apple ». L’application ne vend ni tokens IA ni aucun autre contenu — elle affiche
              uniquement votre solde.
            </li>
            <li>
              <B>Notifications push (iOS et Android, facultatives).</B> Si, après vous être connecté, vous autorisez
              les notifications, nous enregistrons sur notre serveur le jeton de notifications de ce téléphone —
              d’Apple (APNs) sur iPhone, de Google (Firebase Cloud Messaging) sur Android —, lié à votre compte et à
              la session de l’application, ainsi que la langue de l’application et les catégories choisies
              (commandes et livraisons, tokens IA, mises à jour de la calculatrice). Les notifications sont envoyées
              via Apple Push Notification service (iOS) ou Firebase Cloud Messaging de Google (Android) et
              contiennent par exemple le numéro de commande, le statut de l’envoi, le solde de tokens ou la version
              du logiciel — jamais le contenu de vos exercices ni des solutions. Nous supprimons le jeton lors de la
              déconnexion, de la suppression du compte ou lorsque Apple ou Google le signale comme invalide. Vous
              pouvez désactiver des catégories dans l’application (Compte → Notifications push) et toutes les
              notifications dans les réglages d’iOS ou d’Android. Base juridique : art. 6, par. 1, point b) du RGPD.
            </li>
            <li>
              <B>Autorisations.</B> Bluetooth (sur Android : « Appareils à proximité » ; sur Android 11 et versions
              antérieures, le système exige aussi l’autorisation de localisation pour rechercher des appareils
              Bluetooth — l’application ne lit pas votre position), accès à internet, notifications (facultatif — p.
              ex. pour indiquer que la calculatrice envoie un exercice via le téléphone) et exécution en arrière-plan
              (pour que la calculatrice puisse envoyer un exercice lorsque l’application n’est pas ouverte ; sur
              Android, une notification permanente est alors affichée). Vous pouvez retirer ces autorisations à tout
              moment dans les réglages du téléphone — la calculatrice continue de fonctionner en Wi-Fi.
            </li>
          </UL>
          <P>
            Vous téléchargez l’application depuis l’App Store (Apple) ou Google Play (Google) ; les exploitants des
            boutiques traitent les données liées au téléchargement et à la mise à jour de l’application en tant que
            responsables du traitement distincts, selon leurs propres règles. Base juridique : art. 6, par. 1, point
            b), du RGPD (service que vous demandez) et, pour les statistiques et la prévention des abus, art. 6, par.
            1, point f), du RGPD (intérêt légitime).
          </P>
        </>
      ),
    },
    {
      id: "sek-4", eyebrow: "04", short: "Finalités et base juridique", title: "Finalités", accent: "du traitement",
      body: (
        <>
          <P>Aperçu des finalités du traitement et des bases juridiques correspondantes au titre du RGPD.</P>
          <BasisTable
            head={["Finalité du traitement", "Base juridique (RGPD)"]}
            rows={[
              ["Exécution du contrat de vente, y compris la personnalisation de l’exemplaire (code IA, nom sur l’étiquette)", "Art. 6, par. 1, point b), du RGPD"],
              ["Traitement des paiements (Przelewy24, Stripe)", "Art. 6, par. 1, point b), du RGPD"],
              ["Gestion du compte, connexion (y compris avec Google), notes et contrôles", "Art. 6, par. 1, point b), du RGPD"],
              ["Fourniture du service AI Chat dans l’espace client", "Art. 6, par. 1, point b), du RGPD"],
              ["Résolution d’exercices avec la calculatrice KalkMate (envoi de la photo ou du texte de l’exercice au modèle d’IA, historique des exercices et des photos dans l’espace client)", "Art. 6, par. 1, point b), du RGPD"],
              ["Application mobile KalkMate : transmission d’exercices chiffrés via le téléphone, réglages, notes et mises à jour de la calculatrice", "Art. 6, par. 1, point b), du RGPD"],
              ["Mode d’envoi de l’exercice (Wi-Fi / téléphone, version de l’application) — statistiques, diagnostic, limites de requêtes", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Conservation et consultation des photos d’exercices pour diagnostiquer des erreurs, traiter les demandes et prévenir les abus", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Limitation du changement de compte de la calculatrice (identifiant du dernier compte, date du changement) — prévention du contournement des limites", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Aide à distance sur la calculatrice (à votre demande)", "Art. 6, par. 1, point b), du RGPD"],
              ["Chat avec l’assistant IA sur le site (conversation, e-mail, réponse par e-mail)", "Art. 6, par. 1, point b), du RGPD (service fourni à votre demande)"],
              ["Examen des conversations du chat afin d’améliorer le service client et l’assistant", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Association du déroulement de la visite et de l’enregistrement Clarity à la conversation", "Art. 6, par. 1, point a), du RGPD (consentement aux cookies analytiques)"],
              ["Expédition des produits, y compris expéditions internationales et dédouanement", "Art. 6, par. 1, points b) et c), du RGPD"],
              ["Constatation, exercice et défense de droits en justice", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Traitement des réclamations et de la correspondance, y compris les projets de réponse assistés par l’IA", "Art. 6, par. 1, points b), c) et f), du RGPD"],
              ["Émission des factures et tickets de caisse, tenue de la comptabilité", "Art. 6, par. 1, point c), du RGPD (obligation légale)"],
              ["Programme de parrainage (code, commissions, versements)", "Art. 6, par. 1, points b) et c), du RGPD"],
              ["Newsletter et informations commerciales par e-mail", "Art. 6, par. 1, point a), du RGPD (consentement) en lien avec l’art. 398 de la loi polonaise sur les communications électroniques"],
              ["Conservation des preuves de consentement marketing et de la liste des adresses désabonnées", "Art. 6, par. 1, points c) et f), du RGPD (responsabilité)"],
              ["Rappel concernant une commande impayée (Przelewy24)", "Art. 6, par. 1, point b), du RGPD"],
              ["Rappel unique concernant un paiement par carte non finalisé (Stripe), sans remise", "Art. 6, par. 1, point f), du RGPD (intérêt légitime ; possibilité de se désabonner)"],
              ["Rappel de paiement non finalisé avec code de réduction personnel, série de bienvenue, campagnes saisonnières, invitation « Parrainez un ami »", "Art. 6, par. 1, point a), du RGPD (consentement) en lien avec l’art. 398 de la loi polonaise sur les communications électroniques"],
              ["Code de réduction personnel rattaché à une adresse e-mail (vérification lors de la commande)", "Art. 6, par. 1, point b), du RGPD"],
              ["Messages de service automatiques (expédition, conseils après l’achat, solde de tokens faible, messages aux partenaires)", "Art. 6, par. 1, points b) et f), du RGPD"],
              ["Journal des messages automatiques (protection contre les doublons, responsabilité en matière de consentements)", "Art. 6, par. 1, points c) et f), du RGPD"],
              ["Notification de disponibilité", "Art. 6, par. 1, point b), du RGPD (service fourni à votre demande)"],
              ["Carte cadeau (acheteur et bénéficiaire)", "Art. 6, par. 1, point b), du RGPD ; données du bénéficiaire — art. 6, par. 1, point f), du RGPD (remise de la carte)"],
              ["Programme « Parrainez un ami » (code, remise, récompense en tokens)", "Art. 6, par. 1, point b), du RGPD"],
              ["Demande d’avis après la livraison", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Publication d’un avis avec signature", "Art. 6, par. 1, point a), du RGPD (consentement)"],
              ["Statistiques de visites sans cookies (empreinte IP, page, source du trafic)", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Détermination de la source de la commande à partir des statistiques de visites", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
              ["Mémorisation de la source du trafic dans le navigateur (km-attr) et Microsoft Clarity", "Art. 6, par. 1, point a), du RGPD (consentement aux cookies analytiques)"],
              ["Analyse anonyme des achats (entonnoir)", "Données anonymes — le RGPD ne s’applique pas"],
              ["Sauvegardes, sécurité, limitation du nombre de requêtes, prévention des abus", "Art. 6, par. 1, point f), du RGPD (intérêt légitime)"],
            ]}
          />
          <Gap>
            <P>
              La fourniture des données est volontaire, mais nécessaire à la conclusion et à l’exécution du contrat (p. ex.
              nous ne pouvons pas expédier une commande sans adresse de livraison). La fourniture de données pour la newsletter
              et les avis est entièrement volontaire.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-5", eyebrow: "05", short: "Durée de conservation", title: "Durée", accent: "de conservation",
      body: (
        <>
          <P>
            Nous conservons les données personnelles pendant les durées prévues par la loi ou pendant le temps nécessaire à
            la réalisation des finalités du traitement :
          </P>
          <ULWide>
            <li><B>Données transactionnelles, factures et tickets de caisse :</B> 5 ans à compter de la fin de l’année civile au cours de laquelle l’obligation fiscale est née.</li>
            <li><B>Données relatives au contrat :</B> pendant la durée du contrat et pendant la durée exigée par la loi (p. ex. 6 ans en raison de la prescription des créances).</li>
            <li><B>Source de la commande :</B> avec les données de la commande.</li>
            <li><B>Compte, notes, contrôles :</B> jusqu’à la suppression du compte (vous pouvez le faire vous-même dans l’espace client). Les commandes sont ensuite conservées sans lien avec le compte, dans la mesure exigée par la loi.</li>
            <li><B>Données liées aux tokens IA</B> (solde, achats de packs, codes activés)<B> :</B> pendant toute la durée d’existence du compte et 3 ans après sa suppression.</li>
            <li><B>Historique AI Chat :</B> jusqu’à la suppression de la conversation ou du compte par l’utilisateur.</li>
            <li><B>Photos d’exercices de la calculatrice :</B> 180 jours à compter de la prise de vue, puis suppression automatique ; plus tôt — lors de la suppression du compte ou à votre demande.</li>
            <li><B>Mode d’envoi de l’exercice</B> (Wi-Fi / téléphone, version de l’application)<B> :</B> avec l’historique des exercices ; le dernier mode de connexion de la calculatrice — avec les données de la calculatrice.</li>
            <li><B>Historique des exercices et des solutions de la calculatrice</B> (texte saisi de l’exercice, solution, date)<B> :</B> pendant toute la durée d’existence du compte ; supprimé avec le compte ou plus tôt à votre demande.</li>
            <li><B>Association de la calculatrice à un compte :</B> identifiant du dernier compte — 30 jours après la dissociation de la calculatrice (supprimé immédiatement en cas de suppression du compte) ; date du dernier changement de compte — 30 jours à compter du changement.</li>
            <li><B>Statistiques de visites</B> (empreinte IP, navigateur, pages, source du trafic)<B> :</B> 180 jours, puis suppression automatique.</li>
            <li><B>Analyse anonyme des achats :</B> 395 jours (13 mois), puis suppression automatique.</li>
            <li><B>Microsoft Clarity</B> (uniquement avec consentement)<B> :</B> selon les règles de Microsoft — enregistrements de sessions en général jusqu’à 30 jours, données agrégées jusqu’à 13 mois.</li>
            <li><B>Newsletter :</B> jusqu’au retrait du consentement. La preuve du consentement et de son retrait est conservée pendant le délai de prescription des créances (jusqu’à 6 ans) ou jusqu’à la suppression du compte ; une adresse désabonnée de la newsletter ou des rappels reste sur la liste d’opposition afin que nous ne lui écrivions plus jamais.</li>
            <li><B>Paiements par carte non finalisés :</B> 30 jours.</li>
            <li><B>Journal des messages automatiques :</B> 24 mois à compter de l’envoi, puis suppression automatique.</li>
            <li><B>Codes de réduction personnels rattachés à une adresse e-mail :</B> l’adresse est automatiquement dissociée du code 24 mois après son expiration ; un code utilisé dans une commande reste dans les données de la commande.</li>
            <li><B>Inscriptions « Prévenez-moi quand disponible » :</B> jusqu’à l’envoi de la notification, au maximum 180 jours.</li>
            <li><B>Inscriptions à la newsletter non confirmées :</B> jusqu’à l’expiration du lien de confirmation (7 jours), puis suppression automatique (au plus tard le jour suivant).</li>
            <li><B>Cartes cadeaux :</B> comme les données transactionnelles — 5 ans à compter de la fin de l’année civile au cours de laquelle la carte a été payée.</li>
            <li><B>Programme « Parrainez un ami » :</B> pendant toute la durée d’existence du compte du parrain ; données relatives aux récompenses (tokens) — comme les données liées aux tokens IA.</li>
            <li><B>Avis :</B> avis publié — jusqu’à sa suppression à votre demande (ou par nous) ; autres données liées aux demandes d’avis — avec les données de la commande.</li>
            <li><B>Conversations du chat sur le site</B> (e-mail, contenu, déroulement de la visite)<B> :</B> 12 mois à compter du dernier message de la conversation, puis suppression automatique ; plus tôt à votre demande.</li>
            <li><B>Correspondance par e-mail :</B> le temps nécessaire au traitement de la demande, puis jusqu’à l’expiration du délai de prescription d’éventuelles réclamations.</li>
            <li><B>Programme de parrainage :</B> pendant toute la durée de la participation ; données relatives aux versements — 5 ans à compter de la fin de l’année fiscale.</li>
            <li><B>Sauvegardes de la base de données :</B> sauvegardes sur le serveur — 30 jours (toujours au moins les 7 plus récentes) ; sauvegardes hors serveur (sur un serveur privé du Responsable du traitement en Pologne) — 90 jours. Les données supprimées de la base disparaissent des sauvegardes au fil de leur rotation.</li>
          </ULWide>
        </>
      ),
    },
    {
      id: "sek-6", eyebrow: "06", short: "Communication des données", title: "Destinataires", accent: "",
      body: (
        <>
          <P>Les données personnelles peuvent être communiquées aux catégories de destinataires suivantes :</P>
          <ULWide>
            <li><B>PayPro SA (Przelewy24)</B>, Poznań, Pologne – opérateur de paiement pour BLIK, les virements et les cartes.</li>
            <li><B>Stripe</B> (Stripe Payments Europe Ltd., Irlande) – opérateur de paiement pour les cartes et d’autres moyens dans les commandes internationales et les packs de tokens IA. Si vous choisissez le paiement différé <B>Klarna</B>, Klarna traite vos données en tant que responsable du traitement indépendant (y compris pour l’évaluation de la solvabilité).</li>
            <li><B>InPost</B> – livraison en consignes automatiques ; la carte de sélection des consignes (InPost Geowidget) est chargée depuis les serveurs d’InPost uniquement lorsque vous l’ouvrez dans le formulaire de commande.</li>
            <li><B>Intermédiaires d’expédition et transporteurs</B> – Base Courier (anciennement BLPaczka) et Furgonetka (commande des envois) ainsi que les transporteurs qui livrent le colis (InPost, DPD, UPS, GLS et autres indiqués dans l’avis d’expédition) ; pour les envois hors UE — également les agents et autorités douaniers du pays de destination.</li>
            <li><B>Fournisseur d’hébergement de messagerie</B> – seohost.pl – SEOHOST Sp. z o.o., ul. Obornicka 330, 60-689 Poznań, Pologne (KRS 0000939910, NIP 9721323212) (envoi des e-mails transactionnels et de la newsletter, boîte kontakt@kalkmate.pl).</li>
            <li><B>Fournisseur du serveur (VPS)</B> – OVH Sp. z o.o., ul. Swobodna 1, 50-088 Wrocław, Pologne (KRS 0000220286, NIP 8992520556), centre de données à Milan (Italie, UE) (stockage de la base de données, des photos d’exercices et des fichiers des Services).</li>
            <li><B>OpenRouter, Inc.</B> (États-Unis) – intermédiaire pour l’accès aux modèles d’IA ; reçoit les messages AI Chat de l’espace client ainsi que les photos et textes d’exercices envoyés depuis la calculatrice KalkMate (point 3.7) et, à titre de secours, les messages du chat sur le site. Nous ne lui transmettons pas votre adresse e-mail.</li>
            <li><B>Fournisseurs de modèles d’IA</B> (via OpenRouter) – par défaut Google (Gemini) ; si un autre modèle a été choisi dans l’espace client — son fournisseur (sont actuellement proposés notamment des modèles d’Anthropic, OpenAI, xAI, DeepSeek, Alibaba (Qwen), Meta, Mistral AI et Perplexity) ou l’entité qui met ce modèle à disposition pour le compte d’OpenRouter. Ils reçoivent le contenu de la requête, y compris la photo ou le texte de l’exercice provenant de la calculatrice, uniquement afin de générer une réponse ; nous avons désactivé dans les paramètres d’OpenRouter l’utilisation des requêtes pour l’entraînement des modèles, et les modèles DeepSeek et Qwen sont mis à disposition par des prestataires choisis par OpenRouter, et non par leurs développeurs chinois.</li>
            <li><B>Anthropic, PBC</B> (États-Unis) – le modèle d’IA Claude : réponses dans le chat du site (point 3.6), projets de réponse à la correspondance (point 3.13) et traduction des contenus de la newsletter.</li>
            <li><B>Google</B> – connexion avec un compte Google (si vous la choisissez), fenêtre « Avis clients Google » après un achat (point 3.5) et envoi des notifications push sur Android — Firebase Cloud Messaging (si vous les activez, point 3.19).</li>
            <li><B>Microsoft Clarity</B> (Microsoft Corporation) – outil d’analyse (cartes de chaleur, enregistrements de sessions) utilisé uniquement après consentement aux cookies analytiques — voir section 9.</li>
            <li><B>Fournisseur du logiciel comptable</B> – CashDirector S.A., Al. Jerozolimskie 96, 00-807 Varsovie, Pologne (KRS 0000424600, NIP 5222885734) — système comptable en ligne (tenue des livres, données des factures).</li>
            <li><B>Entités habilitées par la loi</B> – autorités publiques, y compris les autorités fiscales et douanières, et tribunaux (si la loi l’exige).</li>
          </ULWide>
          <Gap size={5}>
            <P>
              Les entités qui traitent des données pour notre compte le font sur la base de contrats de sous-traitance et sont
              tenues d’en préserver la confidentialité et d’appliquer des mesures de sécurité appropriées. Les opérateurs de
              paiement, les transporteurs, Google (pour l’enquête), Klarna et les autorités publiques peuvent être des
              responsables du traitement indépendants — ils traitent alors les données selon leurs propres règles. Nous ne
              vendons pas de données personnelles.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-7", eyebrow: "07", short: "Transferts hors EEE", title: "Transferts", accent: "hors EEE",
      body: (
        <>
          <P>
            Certains destinataires (notamment OpenRouter, Anthropic, les fournisseurs de modèles d’IA, Google, Microsoft et
            les sociétés américaines du groupe Stripe) peuvent traiter des données en dehors de l’Espace économique européen
            (EEE), en particulier aux États-Unis. Dans ce cas :
          </P>
          <UL>
            <li>le transfert repose sur une décision d’adéquation de la Commission européenne (pour les entités certifiées dans le cadre du EU-US Data Privacy Framework) ou sur des clauses contractuelles types approuvées par la Commission européenne,</li>
            <li>lorsqu’une commande est expédiée vers un pays hors EEE, nous transmettons les données du destinataire au transporteur et aux autorités douanières de ce pays, car cela est nécessaire à l’exécution du contrat (art. 49, par. 1, point b), du RGPD).</li>
          </UL>
          <Gap>
            <P>Vous pouvez obtenir une copie des garanties appliquées en écrivant à <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>.</P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-8", eyebrow: "08", short: "Droits des utilisateurs", title: "Droits", accent: "des utilisateurs",
      body: (
        <>
          <P>Conformément au RGPD, vous disposez des droits suivants :</P>

          <SubH>8.1. Droit d’accès — art. 15 du RGPD</SubH>
          <P>
            Vous avez le droit d’obtenir la confirmation que des données personnelles vous concernant sont ou ne sont pas
            traitées et, lorsqu’elles le sont, d’y accéder et d’en obtenir une copie.
          </P>

          <SubH>8.2. Rectification — art. 16 du RGPD</SubH>
          <P>Vous avez le droit d’obtenir sans délai la rectification des données inexactes ou de faire compléter les données incomplètes.</P>

          <SubH>8.3. Effacement (« droit à l’oubli ») — art. 17 du RGPD</SubH>
          <P>
            Dans certains cas, vous avez le droit d’exiger l’effacement de vos données personnelles. Vous pouvez supprimer
            vous-même votre compte dans l’espace client — nous supprimons alors le compte, les notes, les contrôles, les
            conversations AI Chat, l’historique des exercices et les photos de la calculatrice ainsi que les consentements ;
            les commandes sont conservées dans la mesure exigée par la loi.
          </P>

          <SubH>8.4. Limitation du traitement — art. 18 du RGPD</SubH>
          <P>Dans certaines situations, vous pouvez exiger la limitation du traitement de vos données.</P>

          <SubH>8.5. Portabilité des données — art. 20 du RGPD</SubH>
          <P>
            Vous avez le droit de recevoir vos données dans un format structuré, couramment utilisé et lisible par machine,
            et de les transmettre à un autre responsable du traitement.
          </P>

          <SubH>8.6. Opposition — art. 21 du RGPD</SubH>
          <P>
            Vous avez le droit de vous opposer au traitement à des fins de marketing ou fondé sur un intérêt légitime (p. ex.
            statistiques de visites, détermination de la source de la commande, rappels de paiement, demandes d’avis, messages
            de service automatiques). Vous pouvez vous désabonner des rappels de paiement et des demandes d’avis via le lien
            figurant dans le message.
          </P>

          <SubH>8.7. Retrait du consentement — art. 7, par. 3, du RGPD</SubH>
          <P>
            Lorsque le traitement est fondé sur le consentement, vous pouvez le retirer à tout moment (newsletter — lien « se
            désabonner » ou espace client ; cookies analytiques — section 9 ; publication d’un avis — par e-mail). Le retrait
            n’affecte pas la licéité du traitement effectué avant celui-ci.
          </P>

          <SubH>8.8. Réclamation auprès de l’autorité de contrôle — art. 77 du RGPD</SubH>
          <P>
            Vous avez le droit d’introduire une réclamation auprès du Président de l’Office polonais de protection des données
            personnelles (PUODO) ou auprès de l’autorité de contrôle de votre pays de résidence si vous estimez que le
            traitement de vos données enfreint le RGPD.
          </P>
          <InfoBox title="PUODO · contact">
            ul. Stawki 2, 00-193 Warszawa, Pologne<br />
            <A href="https://uodo.gov.pl">uodo.gov.pl</A>
          </InfoBox>

          <Gap size={6}>
            <P>
              <B>Pour exercer les droits ci-dessus, veuillez nous contacter par e-mail ou via le formulaire de contact.</B>
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-9", eyebrow: "09", short: "Cookies", title: "Cookies", accent: "",
      body: (
        <>
          <SubH>9.1. Que sont les cookies et le stockage du navigateur</SubH>
          <P>
            Les cookies sont de petits fichiers texte enregistrés sur l’appareil de l’utilisateur lors de la consultation d’un
            site internet. Le stockage du navigateur (localStorage, sessionStorage) fonctionne de manière similaire — nous
            décrivons ci-dessous les deux ensemble.
          </P>

          <SubH>9.2. Catégories et consentement</SubH>
          <ULWide>
            <li><B>Nécessaires</B> — indispensables aux fonctionnalités que vous demandez (connexion, panier, formulaire de commande, paiement, chat, mémorisation de votre choix dans le bandeau). Ils ne nécessitent pas de consentement.</li>
            <li><B>Analytiques</B> — Microsoft Clarity (cartes de chaleur, enregistrements de sessions), mémorisation de la source du trafic et déroulement de la visite associé à une conversation du chat. Nous les utilisons <B>uniquement après un clic sur « Tout accepter »</B> dans le bandeau de consentement.</li>
          </ULWide>
          <P>
            Nous n’utilisons pas de cookies publicitaires ni de pixels de réseaux publicitaires. Les statistiques de visites
            (point 3.2) et l’analyse anonyme des achats (point 3.3) fonctionnent sans cookies et sans rien enregistrer sur
            votre appareil.
          </P>

          <SubH>9.3. Liste des cookies et des clés du stockage du navigateur</SubH>
          <DataTable
            head={["Nom", "Type", "Finalité", "Durée", "Catégorie"]}
            rows={[
              ["kalkmate-cookie-consent", "localStorage", "votre choix dans le bandeau de consentement (version, choix, date)", "jusqu’à modification", "nécessaire"],
              ["next-auth.session-token / __Secure-next-auth.session-token", "cookie (HttpOnly)", "session de l’utilisateur connecté", "30 jours", "nécessaire"],
              ["next-auth.csrf-token, next-auth.callback-url (également avec le préfixe __Host- / __Secure-)", "cookie", "protection CSRF de la connexion, retour après connexion", "session du navigateur", "nécessaire"],
              ["next-auth.state, next-auth.pkce.code_verifier", "cookie", "sécurisation de la connexion avec Google", "jusqu’à 15 min", "nécessaire"],
              ["km_post_auth_redirect", "localStorage", "retour à la bonne page après l’inscription ou la confirmation de l’e-mail", "24 h", "nécessaire"],
              ["km_cart", "localStorage", "contenu du panier", "jusqu’à ce que le panier soit vidé", "nécessaire"],
              ["km_checkout_ctx", "sessionStorage", "pays et e-mail du formulaire pendant la redirection vers le paiement", "jusqu’à la fermeture de l’onglet", "nécessaire"],
              ["__stripe_mid, __stripe_sid", "cookie (Stripe)", "prévention de la fraude aux paiements par carte — définis par Stripe après l’ouverture du formulaire de commande (ou après consentement analytique, lorsque le message de paiement Klarna est affiché)", "1 an / 30 min", "nécessaire"],
              ["km_ref", "localStorage", "code partenaire issu d’un lien de parrainage, afin que la remise s’applique lors de la commande", "30 jours", "nécessaire (à votre demande — accès via un lien avec code)"],
              ["kalkmate-panel-lang", "localStorage", "langue de l’espace client", "jusqu’à modification", "nécessaire"],
              ["km-support-chat", "localStorage", "identifiant de votre conversation dans le chat (reprise après rechargement)", "jusqu’au clic sur « Terminer »", "nécessaire"],
              ["km-support-journey", "sessionStorage", "déroulement de la visite associé à la conversation du chat (point 3.6)", "jusqu’à la fermeture de l’onglet", "analytique (consentement)"],
              ["km-attr", "localStorage", "première et dernière source du trafic, envoyées avec la commande (point 3.4)", "90 jours", "analytique (consentement)"],
              ["_clck, _clsk, CLID, ANONCHK, MR, SM, MUID", "cookie (Microsoft Clarity)", "reconnaissance des utilisateurs qui reviennent, enregistrements de sessions, cartes de chaleur", "de la session à 1 an (selon Microsoft)", "analytique (consentement)"],
            ]}
          />
          <P>
            La fenêtre « Avis clients Google » après un achat (point 3.5) charge un script de Google, qui peut définir ses
            propres cookies Google conformément aux règles de Google. Le panneau d’administration (réservé au personnel) utilise
            un cookie de session distinct.
          </P>

          <SubH>9.4. Microsoft Clarity</SubH>
          <P>
            Microsoft Clarity n’est chargé qu’après consentement aux cookies analytiques dans le bandeau de consentement
            (« Tout accepter »). Nous n’enregistrons pas l’espace client, les pages de connexion et d’inscription,
            l’association de la calculatrice ni le formulaire d’avis, et l’enregistrement s’arrête lorsque l’adresse de la page
            contient des jetons ou des données de paiement. Les données sont traitées par Microsoft Corporation conformément à
            la <A href="https://learn.microsoft.com/en-us/clarity/faq">politique de confidentialité de Microsoft Clarity</A>.
          </P>

          <SubH>9.5. Modification de votre choix et gestion des cookies</SubH>
          <P>
            Vous pouvez modifier ou retirer votre consentement à tout moment via le lien « Paramètres des cookies » en bas de
            chaque page — le bandeau de consentement s’affiche à nouveau ; après avoir choisi « Essentiels uniquement », nous
            supprimons les cookies analytiques et les données enregistrées dans votre navigateur, et les outils d’analyse
            cessent de fonctionner. Vous pouvez également bloquer les cookies dans les paramètres de votre navigateur ;
            toutefois, la désactivation des cookies nécessaires peut empêcher la connexion, l’utilisation du panier ou la
            passation d’une commande.
          </P>
        </>
      ),
    },
    {
      id: "sek-10", eyebrow: "10", short: "Sécurité des données", title: "Sécurité", accent: "",
      body: (
        <>
          <P>
            Nous appliquons des mesures techniques et organisationnelles appropriées afin de protéger les données
            personnelles contre :
          </P>
          <UL>
            <li>l’accès non autorisé,</li>
            <li>la perte,</li>
            <li>la destruction,</li>
            <li>la modification non autorisée,</li>
            <li>la diffusion non autorisée.</li>
          </UL>
          <Gap size={5}>
            <P>Nous utilisons notamment :</P>
          </Gap>
          <UL>
            <li>le chiffrement SSL/TLS (HTTPS), y compris entre la calculatrice et le serveur,</li>
            <li>une connexion Bluetooth chiffrée avec l’application mobile, accessible uniquement aux téléphones appairés avec le code affiché sur l’écran de la calculatrice ; les exercices envoyés via le téléphone sont chiffrés sur tout le trajet entre la calculatrice et le serveur (point 3.19),</li>
            <li>le stockage sécurisé des mots de passe (bcrypt avec sel),</li>
            <li>la sécurisation des sessions utilisateur (cookies HttpOnly, Secure),</li>
            <li>la pseudonymisation des adresses IP dans les statistiques (hachage avec clé secrète),</li>
            <li>la limitation de l’accès aux données aux seules personnes autorisées, avec une connexion à deux facteurs au panneau d’administration,</li>
            <li>des limites de requêtes et une protection contre les robots,</li>
            <li>des mises à jour régulières des logiciels et du système,</li>
            <li>la surveillance de la sécurité de l’infrastructure,</li>
            <li>des sauvegardes quotidiennes de la base de données, dont l’accès est réservé au Responsable du traitement.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-11", eyebrow: "11", short: "Automatisation et profilage", title: "Automatisation", accent: "",
      body: (
        <>
          <P>
            Le Site n’a pas recours à la prise de décision automatisée, y compris le profilage, qui produirait des effets
            juridiques à l’égard des Utilisateurs ou les affecterait de manière significative de façon similaire.
          </P>
          <Gap>
            <P>
              AI Chat dans l’espace client, la résolution d’exercices depuis la calculatrice et l’assistant du chat sur le site
              sont des outils d’assistance qui répondent aux questions des utilisateurs, mais ne prennent pas de décisions
              automatisées produisant des effets juridiques. Le déroulement de la visite associé à une conversation (uniquement
              avec consentement) sert exclusivement à adapter la réponse et à améliorer le site. La source de la commande et
              les statistiques de visites servent uniquement à évaluer les canaux de vente — nous n’en tirons pas de profils de
              clients et ne ciblons pas de publicités. Nous vous informons dans la fenêtre du chat que vous conversez avec une
              IA.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-12", eyebrow: "12", short: "Données des enfants", title: "Données", accent: "des enfants",
      body: (
        <>
          <P>
            Le Site KalkMate.pl peut être utilisé par des personnes mineures (élèves de l’enseignement secondaire). Si
            l’utilisateur a moins de 18 ans, l’achat de la calculatrice et l’utilisation d’AI Chat nécessitent le
            consentement d’un parent ou d’un tuteur légal.
          </P>
          <Gap>
            <P>
              Nous ne collectons pas sciemment de données personnelles d’enfants de moins de 13 ans sans le consentement de
              leurs parents/tuteurs. Une personne de moins de 16 ans ne peut consentir à la newsletter, à la publication d’un
              avis ou aux cookies analytiques qu’avec l’accord d’un parent ou d’un tuteur légal.
            </P>
          </Gap>
        </>
      ),
    },
    {
      id: "sek-13", eyebrow: "13", short: "Modifications de la politique", title: "Modifications", accent: "de la politique",
      body: (
        <>
          <P>
            La présente Politique de confidentialité peut être modifiée en raison de l’évolution des technologies, de
            modifications de la législation ou de changements dans l’activité du Site.
          </P>
          <Gap>
            <P>Nous informerons les Utilisateurs de toute modification importante par :</P>
          </Gap>
          <UL>
            <li>un message sur la page d’accueil du Site,</li>
            <li>un e-mail (pour les utilisateurs enregistrés).</li>
          </UL>
          <Gap>
            <P>
              La version en vigueur de la Politique de confidentialité est toujours disponible à l’adresse :{" "}
              <A href="/fr/polityka-prywatnosci">kalkmate.pl/fr/polityka-prywatnosci</A>
            </P>
          </Gap>
          <SubH>Historique des modifications</SubH>
          <UL>
            <li><B>2026-12-22</B> — notifications push sur Android via Firebase Cloud Messaging de Google (point 3.19, section 6); limitation du changement de compte de la calculatrice : identifiant du dernier compte et date du changement (point 3.7, sections 4 et 5).</li>
            <li><B>2026-12-21</B> — application mobile KalkMate : Bluetooth, « Internet via le téléphone », mises à jour via le téléphone, autorisations, compte KalkMate dans l’application iOS avec « Se connecter avec Apple » et suppression du compte (point 3.19, sections 4, 5 et 10).</li>
            <li><B>2026-12-19</B> — messages automatiques (de service et marketing) et journal des envois (point 3.15), rappel de paiement non finalisé avec code de 5 % pour les personnes ayant donné leur consentement (point 3.10), formulaire d’inscription à la newsletter et document « 30 exercices de la matura » (point 3.9), notification de disponibilité (point 3.16), cartes cadeaux (point 3.17), programme « Parrainez un ami » (point 3.18) ; nouvelles durées de conservation (section 5).</li>
            <li><B>2026-12-14</B> — statistiques de visites sans cookies, analyse anonyme des achats, source de la commande, newsletter et consentement marketing, rappels de paiement, demandes d’avis, Avis clients Google, Anthropic (Claude), transporteurs et douane, aide à distance, liste des cookies et du stockage du navigateur ; correction des données des prestataires (e-mail, base de données).</li>
            <li><B>2026-12-02</B> — photos d’exercices de la calculatrice.</li>
          </UL>
        </>
      ),
    },
    {
      id: "sek-14", eyebrow: "14", short: "Contact", title: "Contact", accent: "",
      body: (
        <>
          <P>
            Pour toute question relative au traitement des données personnelles et à l’exercice de vos droits, veuillez nous
            contacter :
          </P>
          <UL>
            <li>E-mail : <A href="mailto:kontakt@kalkmate.pl">kontakt@kalkmate.pl</A>,</li>
            <li>Téléphone : <A href="tel:+48600580888">+48 600 580 888</A>,</li>
            <li><A href="/fr/pomoc#kontakt">Formulaire de contact</A>{" "}disponible sur le site.</li>
          </UL>
          <Gap size={5}>
            <P>Nous répondons dans les meilleurs délais et en tout état de cause dans un délai d’un mois à compter de la réception de la demande (art. 12, par. 3, du RGPD).</P>
          </Gap>
        </>
      ),
    },
  ],
  thanks: (
    <>
      Merci de votre confiance et d’utiliser KalkMate.pl. Nous attachons une importance particulière
      à la protection de votre vie privée et à la sécurité de vos données personnelles.
    </>
  ),
  footerNote: "Dernière mise à jour · 2026-12-22 (notifications push sur Android)",
  otherDocLabel: "→ Conditions générales de vente",
  homeLabel: "← Accueil",
};

export default doc;
