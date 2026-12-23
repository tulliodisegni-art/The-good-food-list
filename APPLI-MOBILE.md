# Cozy Spots sur l'App Store et Google Play

## Le choix : Capacitor plutôt qu'une réécriture Expo

| | Capacitor (retenu) | Réécriture Expo (React Native) |
|---|---|---|
| Travail | L'appli web actuelle tourne telle quelle dans une coque iPhone / Android. Quelques jours. | Tout refaire : carte, filtres, fiches, amis, ajout par l'IA, hors connexion. Plusieurs semaines. |
| Une seule appli à faire vivre | Oui : le site et les applis partagent le même code. | Non : le site et l'appli divergent. |
| Fabriquer l'appli iPhone depuis Windows | GitHub Actions (Mac de GitHub, gratuit tant que le dépôt est public). | EAS Build, qui demande un compte Expo. |
| Risque de refus « simple site emballé » (règle 4.2 d'Apple) | Réel, mais couvert par : notifications, partage natif, position, suppression du compte, code de démonstration. | Plus faible. |
| Sensation « vraie appli » | Bonne (déjà pensée pour le téléphone). | Meilleure (animations natives). |

Expo vaudra le coup plus tard si Apple refuse malgré tout, ou si l'appli a besoin de fonctions natives poussées (widgets, extension de partage). Le travail fait ici (serveur, notifications, suppression de compte) resservira tel quel.

## Ce qui a été ajouté

- `package.json`, `capacitor.config.json`, dossiers `ios/` et `android/` : les projets des applis.
- `native.js` : ne fait rien sur le site. Dans l'appli, il prend la liste à jour sur le site (copie livrée en secours), active les notifications, gère le bouton retour d'Android et le partage.
- Réglages › Mon compte › **Supprimer mon compte** (obligatoire chez Apple et Google). Le compte est commun à Repz, Mijonote et Jobello : le message le dit.
- Réglages › **Notifications** : demandes d'abonnement, demandes acceptées, nouvelles adresses des amis (au plus une par ami et par heure).
- **Pas d'écran d'invitation dans l'appli des stores** (ouverte à tous avec un compte, décision du 17/12/2026 ; le site reste sur invitation). « Inviter un ami » et « Envoyer l'appli » partagent la page `rejoindre.html` du site : installer l'appli, créer son compte, chercher le pseudo de l'ami.
- Dans l'appli, plus d'astuce « Sur l'écran d'accueil » ni de clé d'IA à coller : l'appli passe par le serveur.
- `supabase/app-stores.sql` : fonction `delete_my_account` et déclencheurs des notifications Cozy Spots.
- `supabase/functions/notifications` : la fonction d'envoi existante, qui sait maintenant écrire aux iPhone (APNs) et aux Android (Firebase), en plus des navigateurs.
- `.github/workflows/appli-mobile.yml` : fabrique à chaque envoi sur la branche une **APK Android** et une **appli iPhone pour simulateur** (rubrique « Artifacts » du passage).

Mettre à jour les applis après une modification du site : `npm run sync`. Refaire les icônes : `npm run icones`.

## Partager › Cozy Spots (Instagram, Google Maps, Safari…)
iPhone : extension `ios/App/Partage` (cible « Partage », `fr.officinadisegni.goodfood.partage`) ; Android : menu Partager (`MainActivity.java`). Les deux ouvrent `cozyspots://partage?texte=…`, que `native.js` passe à la page comme le partage du site (`?texte=…`, lu par `app.js`).

## Mises à jour de l'appli
Chaque changement de l'appli passe par une nouvelle version envoyée aux stores (workflow « Envoi aux stores » ci-dessous),
vérifiée par Apple et Google. La « mise à jour express » (nouveau code téléchargé en silence avec `@capgo/capacitor-updater`)
a été retirée le 18/12/2026 : Apple a refusé la version de test de Cozy Spots pour cette raison (règle 2.5.2, une appli
ne doit pas télécharger de code qui change son fonctionnement après la vérification). Le site, lui, se met à jour comme avant.

## Envoi aux stores (TestFlight et Google Play)
Workflow `.github/workflows/stores.yml` : GitHub › Actions › « Envoi aux stores (TestFlight et Google Play) » ›
Run workflow, puis choisir iPhone, Android ou les deux, et le numéro de version (`1.0` pour la première). Le numéro de
fabrication se met tout seul (numéro du passage × 10 + essai) : il grandit toujours, même si on relance. Sur une PR qui
touche la fabrication, le même workflow fait un **essai à blanc** : tout est fabriqué (avec une clé Android jetable),
rien n'est signé par Apple ni envoyé.

**iPhone (TestFlight)** : aucun certificat à fabriquer ni à renouveler. L'archive est fabriquée sans signature, puis
Apple la signe au moment de l'envoi (« signature dans le nuage ») grâce à une clé d'API App Store Connect. Les autorisations de l'appli (`App.entitlements` : notifications) sont gardées dans l'archive avant la signature.
À faire une fois, quand le compte Apple Developer est validé :
1. App Store Connect › Apps › « + » › Nouvelle app : iOS, nom « Cozy Spots », langue Français, identifiant `fr.officinadisegni.goodfood`
   (s'il n'est pas proposé, le créer avant dans Certificates, Identifiers & Profiles › Identifiers), SKU au choix.
2. App Store Connect › Utilisateurs et accès › Intégrations › Clés d'API de l'équipe : générer une clé avec l'accès
   **Admin** (exigé pour la signature dans le nuage) et télécharger le fichier `.p8` (une seule fois possible).
   La même clé sert pour Mijonote, Cozy Spots et Jobolino.
3. Secret du dépôt (Settings › Secrets and variables › Actions › New repository secret) : `ASC_KEY_P8` (tout le
   contenu du `.p8`). Les identifiants, qui ne sont pas secrets, sont déjà écrits dans le workflow : `APPLE_TEAM_ID`
   `P5NW5SQ9Q9`, `ASC_KEY_ID` `KU6A4954ND` (clé « GitHub envoi », Admin, créée le 18/12/2026), `ASC_ISSUER_ID`
   `e61306bc-0c51-486f-8c45-6239326e8e3e`. Un secret du même nom les remplace (par exemple avec une nouvelle clé).
4. Lancer le workflow : la version arrive dans TestFlight après 10 à 30 minutes de traitement par Apple. S'ajouter
   comme testeur interne, puis l'installer avec l'appli TestFlight sur l'iPhone.

**Android (Google Play)** :
1. Clé d'envoi : un fichier `.jks` créé une fois (`keytool -genkeypair -keystore envoi.jks -alias envoi -keyalg RSA
   -keysize 2048 -validity 10000`) et gardé précieusement ; si elle est perdue, Google peut la remplacer (la clé qui
   signe vraiment l'appli reste chez Google : « signature des applis par Google Play »). Secrets :
   `ANDROID_KEYSTORE_BASE64` (le fichier en base64), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
2. La toute première version se dépose à la main (Google l'exige pour une nouvelle appli) : télécharger le paquet
   `.aab` du passage (rubrique « Artifacts ») et le déposer dans Play Console › Tester › Tests internes.
3. Ensuite, envoi direct en test interne (en brouillon) si le secret `PLAY_SERVICE_ACCOUNT_JSON` existe : clé JSON
   d'un compte de service Google Cloud, invité dans Play Console › Utilisateurs et autorisations avec le droit de publier.

Images des fiches (icône 512 × 512 en PNG 32 bits, captures aux tailles Apple et Google, image de présentation
1024 × 500) : dans les fichiers du projet (Bibliothèque), dossier `stores/cozy-spots`, faites le 17/12/2026.

## Conformité App Store, Google Play et RGPD (19/11/2026)

| Exigence | Où |
|---|---|
| Fonctions natives (règle 4.2) | Notifications, partage, position, bouton retour (`native.js`) |
| Signaler et bloquer (règle 1.2) | « Signaler » sur les fiches, les avis et les adresses d'amis ; « Bloquer » dans Mes amis (`moderation.js`, `supabase/moderation.sql`, `supabase/projet-good-food.sql`). Chaque signalement t'envoie une notification. |
| Contact visible | Réglages › Aide et confidentialité : contact@officinadisegni.fr |
| Accord avant l'IA (règle 5.1.2, RGPD) | Demandé avant le premier envoi, révocable dans les Réglages (`aiConsent` dans `app.js`) |
| Suppression du compte | Dans l'appli, et sur le site : `supprimer-compte.html` (à donner à Google Play) |
| Kasher / halal (RGPD, art. 9) | Le filtre n'est ni enregistré ni synchronisé : rien à faire |
| RLS Supabase | Activé sur toutes les tables des deux projets |
| iOS | `ITSAppUsesNonExemptEncryption` à false, `PrivacyInfo.xcprivacy` |
| Documents | `confidentialite.html`, `cgu.html`, `mentions-legales.html`, liés depuis l'appli et l'écran de connexion |

URL à donner aux stores une fois `main` publié : https://tulliodisegni-art.github.io/The-good-food-list/confidentialite.html et …/supprimer-compte.html

## À faire toi-même (comptes, clés, signature)

1. ~~**Nom**~~ : fait le 10/11/2026, l'appli s'appelle **Cozy Spots** (« Good Food » entrait en conflit avec BBC Good Food et The Good Food List existait déjà). Libre sur l'App Store France et US à cette date. L'identifiant `fr.officinadisegni.goodfood` est invisible pour les utilisateurs : on le garde.
2. ~~Supabase : installer `supabase/app-stores.sql` et déployer `supabase/functions/notifications`~~ : fait le 10/11/2026 (fonction en version 3, testée sur un compte fictif).
3. **Apple** (compte développeur) : clé APNs « Notifications Cozy Spots » créée le 18/12/2026 (Key ID `DB5F4WFZY8`,
   Sandbox & Production). Dans Supabase › projet **Good Food** › Edge Functions › Secrets, un seul secret à poser :
   `APNS_KEY` (contenu du .p8). `APNS_KEY_ID`, `APNS_TEAM_ID` (`P5NW5SQ9Q9`) et `APNS_TOPIC`
   (`fr.officinadisegni.goodfood`) sont écrits dans la fonction ; un secret du même nom les remplace.
   La fonction d'envoi et son réveil chaque minute sont en place dans ce projet depuis le 17/12/2026
   (`supabase/notifications-cozy.sql`, testés). L'identifiant de l'appli avec « Push Notifications » est créé par
   l'envoi sur TestFlight (signature automatique) ; sinon, le créer à la main. TestFlight : voir « Envoi aux stores ».
4. **Google** : notifications Android **plus tard** (décision du 17/12/2026 : iPhone d'abord). Sans Firebase, l'appli
   Android cache le réglage Notifications, et la ligne des notifications est retirée de la fiche Google Play. Pour les
   ajouter : projet Firebase, `google-services.json` dans le secret GitHub `GOOGLE_SERVICES_JSON`, compte de service
   dans le secret Supabase `FCM_SERVICE_ACCOUNT` (projet Good Food), puis nouvelle version sur Google Play.
   Clé d'envoi Android : voir « Envoi aux stores ».
5. **Revue** : plus de code d'invitation (appli ouverte à tous). Compte de revue `revue@officinadisegni.fr`, créé par
   Tullio dans Supabase › projet **Good Food** › Authentication › Users › Add user (mot de passe de son choix,
   « Auto Confirm User » coché) ; Claude y ajoute ensuite des envies et des notes. À donner dans App Store Connect
   (« Informations de connexion ») et dans la Play Console (« Accès aux applis »).

## Rendre le dépôt privé ?

Recommandé, mais pas tout de suite :
- Sur un compte GitHub gratuit, un dépôt privé **coupe le site GitHub Pages**. L'appli web et la liste à jour lue par les applis s'arrêteraient. Il faut GitHub Pro (4 $/mois) ou un autre hébergeur.
- Les minutes GitHub Actions deviennent payantes au-delà du forfait. Une fabrication iPhone (Mac) compte 10 fois.
- Même privé, `data/places.json` reste téléchargeable par qui a l'appli ou le lien du site. Pour vraiment protéger la liste, il faudrait la servir depuis Supabase aux seuls membres invités.

Ordre conseillé : publier sur les stores, puis passer le dépôt en privé avec GitHub Pro, puis protéger la liste dans Supabase.

## Appli des stores : règles du lancement public (04/12/2026)

Le site web reste tel quel pour Tullio et ses amis. Seule l'appli App Store / Google Play (`window.GF_NATIVE`) change :

| Point | Dans l'appli des stores |
|---|---|
| Invitation | Aucune : ouverte à tous avec un compte (17/12/2026). « Inviter un ami » envoie `rejoindre.html`. |
| Comptes | À part, dans le projet Supabase « Good Food » (`supabase/comptes-appli.sql`), pas ceux de Repz, Mijonote et Jobello. Réglage : `GF_STORE_ACCT` dans `native.js`. Les amis du site recréeront un compte dans l'appli. |
| IA | Réservée au propriétaire (la formule gratuite de Gemini est interdite pour des membres en Europe). |
| Publier pour tous | Réservé au propriétaire. Une adresse publiée par un membre du site n'apparaît dans l'appli qu'une fois validée (bouton « Valider pour l'appli des stores » sur la fiche, `valide` dans `data/modifs.json`). |
| Photos | Même règle que le site depuis le 13/12/2026 : seulement les photos des membres, les photos libres de Wikimedia Commons (créditées) et celles d'un resto qui a donné son accord. Aucune photo reprise des sites des restos, de Google Maps ou de la presse (`photoOk` dans `app.js`). |

À faire au moment de publier :
1. Créer ton compte dans l'appli : il est reconnu comme propriétaire grâce à `gf_settings` (e-mail rangé dans la base, pas dans le dépôt).
2. Supabase › projet Good Food › Authentication › URL Configuration : mettre l'adresse du site comme « Site URL » (liens de confirmation et de mot de passe oublié).
3. ~~Déployer `supabase/functions/notifications` dans le projet Good Food et créer la tâche cron « notifications »~~ :
   fait le 17/12/2026 (`supabase/notifications-cozy.sql`). Il reste les secrets APNs (point 3 plus haut).
4. La page `supprimer-compte.html` demande où le compte a été créé (appli ou site) : c'est elle qu'on donne à Google Play.
5. Le jour de la sortie : mettre les liens App Store et Google Play dans `rejoindre.html` (constante `STORES`) ;
   tant qu'ils sont vides, la page dit « Bientôt sur l'App Store et Google Play ».

## Widgets de l'écran d'accueil (décembre 2026)

- **iPhone** : extension `ios/App/WidgetAccueil` (WidgetKit, `WidgetCozy.swift`). Moyen = 3 adresses ouvertes près de toi ; petit = une de tes envies qui va avec l'heure (café le matin, manger midi et soir, un verre la nuit) ; écran verrouillé = rectangle + rond (nombre d'adresses ouvertes). Le widget recalcule « ouvert » toutes les 30 min à partir des horaires.
- **Android** : `WidgetAccueil.java` (3 adresses ouvertes), recalcul toutes les 30 min.
- **Données** : `native.js` (`donneesWidget`) envoie au plugin natif `Widget` (`WidgetPont.swift` / `WidgetPlugin.java`) les 40 adresses avec horaires à moins de 3 km de la dernière position, les envies (`want`) et de petites photos. Dossier partagé iPhone : App Group `group.fr.officinadisegni.goodfood`.
- **Liens** : `cozyspots://lieu?id=…` ouvre la fiche, `cozyspots://ouvrir` l'appli.
