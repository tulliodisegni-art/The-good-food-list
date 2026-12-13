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
- Fenêtre « Inviter » du propriétaire : bouton **Code pour la revue Apple / Google** (un code valable sur 50 appareils).
- Dans l'appli, plus d'astuce « Sur l'écran d'accueil » ni de clé d'IA à coller : l'appli passe par le serveur.
- `supabase/app-stores.sql` : fonction `delete_my_account` et déclencheurs des notifications Cozy Spots.
- `supabase/functions/notifications` : la fonction d'envoi existante, qui sait maintenant écrire aux iPhone (APNs) et aux Android (Firebase), en plus des navigateurs.
- `.github/workflows/appli-mobile.yml` : fabrique à chaque envoi sur la branche une **APK Android** et une **appli iPhone pour simulateur** (rubrique « Artifacts » du passage).

Mettre à jour les applis après une modification du site : `npm run sync`. Refaire les icônes : `npm run icones`.

## Mise à jour express (nouveau code sans repasser par les stores)
À chaque mise en ligne, le site publie aussi le code web de l'appli : `appli/maj.json` et `appli/web-<numéro>.zip`
(fabriqués par `scripts/paquet_appli.mjs`, appelé dans `deploy.yml`). L'appli installée (`native.js`) lit `maj.json`
au démarrage et à chaque retour dans l'appli, télécharge le paquet en silence et le prend au démarrage suivant.
Module : `@capgo/capacitor-updater` (libre et gratuit), réglé pour ne parler à aucun serveur de Capgo
(`capacitor.config.json` : `autoUpdate` à false, adresses vides) ; rien n'est envoyé à personne.

- **Qui le reçoit** : seulement les numéros d'appli listés dans `appli-natifs.json` (ex. `"1.0"`). La liste est vide au
  départ. Ajouter un numéro seulement quand Apple **et** Google ont validé cette version : pendant leur vérification,
  l'appli garde ainsi son code d'origine, comme l'exigent les règles des stores.
- **Ce qui passe** : textes, écrans, couleurs, corrections (HTML, CSS, JavaScript). **Ce qui ne passe pas** : un nouveau
  module natif (notifications, appareil photo…), l'icône, les permissions. Pour ça, nouvelle version sur les stores, et
  retirer de la liste les anciens numéros qui n'ont pas ce module.
- **Sécurité** : le paquet est vérifié par son empreinte SHA-256. Si le nouveau code ne démarre pas en 15 secondes,
  l'appli revient seule au précédent et ne réessaie pas cette version.
- **Discrétion** : rien ne s'affiche à l'écran (Apple refuse les messages du type « mise à jour en cours »).
- Le numéro du code (`window.APPLI_VERSION`, mis par `scripts/build_www.mjs`) est l'empreinte des fichiers de `www/`,
  sans `data/` (la liste est lue en direct sur le site) : même code, même numéro, donc rien à télécharger chaque matin.
- Les réglages propres à l'appli installée (`GF_NATIVE_CFG`, ex. Firebase) ne sont pas dans le paquet : `native.js`
  reprend ceux que le code d'origine a gardés sur le téléphone.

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
3. **Apple** (compte développeur) : créer l'identifiant `fr.officinadisegni.goodfood` avec « Push Notifications », une clé APNs (.p8), puis ajouter dans Supabase les secrets `APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_TOPIC`. Pour TestFlight : une clé d'API App Store Connect dans les secrets GitHub, et on ajoutera l'étape de signature au workflow.
4. **Google** (Play Console + Firebase) : créer le projet Firebase, mettre `google-services.json` dans le secret GitHub `GOOGLE_SERVICES_JSON` et le compte de service dans le secret Supabase `FCM_SERVICE_ACCOUNT`. Une clé de signature pour la version Play Store.
5. **Revue** : dans l'appli, créer le code de revue (Inviter › Code pour la revue), créer un compte de démonstration (e-mail et mot de passe), puis donner les deux dans App Store Connect (« Informations de connexion » et « Notes ») et dans la Play Console (« Accès aux applis »). Supprimer le code après la validation.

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
| Comptes | À part, dans le projet Supabase « Good Food » (`supabase/comptes-appli.sql`), pas ceux de Repz, Mijonote et Jobello. Réglage : `GF_STORE_ACCT` dans `native.js`. Les amis du site recréeront un compte dans l'appli. |
| IA | Réservée au propriétaire (la formule gratuite de Gemini est interdite pour des membres en Europe). |
| Publier pour tous | Réservé au propriétaire. Une adresse publiée par un membre du site n'apparaît dans l'appli qu'une fois validée (bouton « Valider pour l'appli des stores » sur la fiche, `valide` dans `data/modifs.json`). |
| Photos | Même règle que le site depuis le 13/12/2026 : seulement les photos des membres, les photos libres de Wikimedia Commons (créditées) et celles d'un resto qui a donné son accord. Aucune photo reprise des sites des restos, de Google Maps ou de la presse (`photoOk` dans `app.js`). |

À faire au moment de publier :
1. Créer ton compte dans l'appli : il est reconnu comme propriétaire grâce à `gf_settings` (e-mail rangé dans la base, pas dans le dépôt).
2. Supabase › projet Good Food › Authentication › URL Configuration : mettre l'adresse du site comme « Site URL » (liens de confirmation et de mot de passe oublié).
3. Déployer `supabase/functions/notifications` dans le projet Good Food (avec sa clé publique et ses secrets APNs / Firebase) et créer la tâche cron « notifications » comme dans le projet Jobello.
4. La page `supprimer-compte.html` demande où le compte a été créé (appli ou site) : c'est elle qu'on donne à Google Play.
