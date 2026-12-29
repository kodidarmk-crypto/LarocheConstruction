# Laroche Construction — installation et mise en production

Le site conserve ses pages HTML, ses styles et ses URL existantes. Next.js sert les pages et les routes API; PostgreSQL/Supabase conserve les données. Les opérations de paiement SasPay, courriels Gmail, notifications Telegram et lecture des données YouTube sont exécutées côté serveur. Ce dépôt ne contient aucun secret.

Les fichiers HTML/CSS/JS et images fournis sont conservés dans les dossiers sources (`page/`, `Style/`, `JS/`, `Images/`) et recopiés à l’identique dans `public/`, le répertoire réellement servi par Next.js. Si vous modifiez le frontend, recopiez la ressource modifiée vers `public/` et vérifiez cette synchronisation avec `npm test`.

> **État du projet :** le projet Supabase existant est actif et les migrations de moindre privilège et de téléchargement à usage unique ont été appliquées. Le dépôt GitHub autorisé contient le code correspondant. Vercel et SasPay sandbox restent à configurer et à tester. Aucun paiement réel ni achat de domaine n’a été effectué. N’activez pas les paiements de production tant que les étapes « avant lancement » ne sont pas terminées.

## 1. Prérequis

- Node.js 20.9 ou ultérieur et npm 10 (version fournie dans le dépôt : `npm@10.9.9`).
- Git et un compte GitHub.
- Docker Desktop ou Docker Engine actif, et la [CLI Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started) pour lancer PostgreSQL/Auth/Storage en local.
- Un compte Supabase pour l’environnement cloud, un compte Vercel connecté à GitHub, et des comptes développeur nécessaires uniquement aux intégrations activées.

## 2. Démarrer le site avec la base locale

Depuis le dossier racine de ce projet :

```bash
npm ci
supabase start
supabase status
cp .env.example .env.local
```

La base cloud et les fichiers de migrations du dépôt ne sont pas encore baselinés de façon identique. Pour un environnement local jetable, ouvrez Supabase Studio, puis exécutez `supabase/schema.sql` dans SQL Editor après avoir vérifié son contenu. N’utilisez pas `supabase db reset` ni `supabase db push` sur le projet cloud existant avant réconciliation des migrations.

Dans `.env.local`, recopiez les valeurs **locales** indiquées par `supabase status` :

- `SUPABASE_URL` : URL API locale, en général `http://127.0.0.1:54321`.
- `SUPABASE_ANON_KEY` : clé publique locale `anon`/`publishable`.
- `SUPABASE_SERVICE_ROLE_KEY` : clé privée locale `service_role`/`secret`; elle ne doit jamais commencer par `NEXT_PUBLIC_` et ne doit jamais être envoyée au navigateur.
- `SITE_URL=http://localhost:3000`.
- `ADMIN_SESSION_SECRET` : secret aléatoire d’au moins 32 caractères. Par exemple, exécutez `openssl rand -base64 48` puis collez la sortie dans `.env.local` uniquement.

Les intégrations peuvent rester vides pour les premiers essais. SasPay est préconfiguré sur le serveur sandbox par défaut. Sans clés externes, les formulaires qui nécessitent ces services indiquent que l’envoi ou le paiement n’est pas disponible; les pages et l’interface d’administration restent consultables.

Créer un compte administrateur **local** : ouvrez Supabase Studio (l’adresse apparaît avec `supabase status`, généralement `http://127.0.0.1:54323`), ajoutez un utilisateur Auth avec un email et un mot de passe de test, puis copiez son UUID. Dans l’éditeur SQL de Studio, remplacez les deux occurrences de `<UUID_AUTH>` et `'<PIN_LOCAL_6_CHIFFRES>'` ci-dessous. Ne committez jamais le PIN réel.

```sql
insert into public.admin_users (user_id)
values ('<UUID_AUTH>')
on conflict (user_id) do nothing;

insert into private.admin_pin_credentials (user_id, pin_hash)
values ('<UUID_AUTH>', extensions.crypt('<PIN_LOCAL_6_CHIFFRES>', extensions.gen_salt('bf')))
on conflict (user_id) do update
set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, changed_at = now();
```

Lancer ensuite :

```bash
npm run dev
```

Ouvrez `http://localhost:3000`. Les routes utiles sont `/`, `/plans`, `/projet` et `/688760026` pour l’administration. Le chemin non standard n’est pas une protection d’accès : l’authentification serveur, le PIN et la limitation des tentatives restent indispensables. **`supabase db reset` supprime les données locales et rejoue toutes les migrations**; la branche actuelle n’est pas une baseline CLI validée, donc n’utilisez cette commande que sur une base jetable après réconciliation. Ne la pointez jamais sur les données de production.

### Réinitialiser un PIN local

Connectez-vous à Supabase Studio et rejouez la seconde requête ci-dessus avec le même UUID et un nouveau PIN à six chiffres. Le PIN n’est stocké que sous forme bcrypt.

## 3. Variables d’environnement

`.env.example` est un inventaire de noms sans valeurs secrètes. Créez `.env.local` localement; `.env`, `.env.local` et les variantes `.env.*` sont ignorés par Git, à l’exception de `.env.example`. Ne mettez jamais de clé serveur dans du HTML, du JavaScript public, un fichier commité ou une variable `NEXT_PUBLIC_*`.

| Variable | Utilité | Obligatoire |
| --- | --- | --- |
| `SITE_URL` | Origine canonique utilisée pour les retours de paiement et les liens d’email. En local : `http://localhost:3000`; en production : domaine HTTPS final. | Oui |
| `ADMIN_SESSION_SECRET` | Chiffrement du cookie de session d’administration; 32 caractères minimum. | Oui pour l’admin |
| `SUPABASE_URL` | URL du projet local ou cloud. | Oui |
| `SUPABASE_ANON_KEY` | Clé publique employée uniquement pour l’authentification Supabase côté serveur. | Oui pour l’admin |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé privée du backend qui contourne le RLS; la garder côté serveur. | Oui pour les API |
| `SASPAY_API_KEY` | Clé serveur SasPay sandbox (`sk_test_…`) ou production (`sk_live_…`). | Paiements |
| `SASPAY_API_BASE_URL` | En test : `https://sandbox-api.saspay.me/api/v1`; en production : `https://api.saspay.me/api/v1`. | Paiements |
| `SASPAY_WEBHOOK_SECRET` | Secret configuré pour le webhook; la signature est vérifiée par le backend. | Webhooks |
| `PLAN_DOWNLOAD_SECRET` | Secret aléatoire dédié de 32 octets minimum pour créer des liens HMAC personnels. Ne pas le changer tant que des liens inutilisés existent. | Oui pour les commandes payantes |
| `YOUTUBE_CHANNEL_ID` | ID exact de la chaîne publique lue via son flux RSS; aucune clé API YouTube n’est requise. | Vidéos dynamiques |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Bot et chat de notification des demandes. | Notification Telegram |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER` | OAuth et identité d’envoi Gmail côté serveur. | Courriels |
| `LEADS_NOTIFICATION_EMAIL` | Adresse de l’équipe recevant les demandes. | Optionnel si Telegram est opérationnel |

Configurez des valeurs séparées pour local, preview et production. Ne copiez pas les clés locales vers Vercel.

Les formulaires de projet et de commande n’inscrivent une adresse à la newsletter qu’après un consentement explicite. La confirmation par email est envoyée si Gmail est configuré. La désinscription exige le lien personnel avec jeton envoyé à l’abonné; le formulaire public sans jeton explique comment retrouver ce lien ou contacter l’équipe. L’admin peut composer une campagne newsletter (objet, titre, contenu, image) : elle est mise en file d’envoi, puis envoyée par lots avec un lien personnel de désinscription dans chaque email ; les adresses invalides ou en doublon sont désinscrites automatiquement.

Les commandes payantes utilisent un lien de téléchargement unique par commande. L’email et la page de retour ouvrent `/page/plan-download.html`; ouvrir cette page ne consomme pas le lien, seul le clic sur « Télécharger le plan » le fait. Le jeton ne contient pas de date d’expiration et son hash est conservé dans `plan_orders`; une fonction SQL réserve le téléchargement une seule fois. Le serveur transmet le PDF depuis le bucket privé au lieu d’exposer un lien Supabase réutilisable. Une erreur de lecture du stockage libère la réservation; une coupure réseau après celle-ci peut nécessiter une aide du support. Le secret `PLAN_DOWNLOAD_SECRET` doit être défini dans chaque environnement; le changer invalide les liens non utilisés déjà envoyés.

Dans le catalogue, cliquer sur l’image d’un plan affiche son PDF dans un aperçu avec un lien signé valable cinq minutes; le chemin du fichier privé n’est pas exposé dans la liste publique. Le bouton du prix ouvre le formulaire de commande. Le serveur relit le prix dans Supabase, crée la commande, puis initialise le checkout hébergé SasPay.

Le backend impose le bucket privé `plans-private`, le bucket média public `site-media`, le pays de paiement `CM` et la devise `XAF`; ces paramètres de sécurité et de catalogue ne sont pas modifiables au moyen de variables d’environnement.

## 4. Supabase cloud

Le projet cloud déjà rattaché à Laroche Construction est `irvpphhsljmhajxoasob` et se trouve en région `eu-west-1`. Les étapes suivantes décrivent une installation **neuve**; ne les exécutez pas sur ce projet existant. Son historique de migrations diffère du schéma initial fourni dans l’archive.

1. Créez un projet Supabase et conservez son mot de passe PostgreSQL dans un gestionnaire de mots de passe.
2. Dans Supabase → **SQL Editor**, pour une première installation selon la méthode manuelle, exécutez le contenu de [`supabase/schema.sql`](supabase/schema.sql). Il crée les tables, fonctions privées, RLS, politiques Storage et buckets.
3. **Ne réexécutez pas ce script sur une base de production existante sans audit/sauvegarde.** Il s’agit d’une installation de base, pas d’une migration de données d’un ancien système.
4. Dans Supabase → **Authentication → Users**, créez l’utilisateur administrateur, puis, depuis SQL Editor, ajoutez son UUID dans `public.admin_users` et définissez son PIN hashé comme montré pour l’environnement local. Utilisez un mot de passe robuste et un PIN non réutilisé.
5. Configurez les secrets cloud uniquement dans Vercel. Supabase ne doit pas recevoir les clés SasPay, Gmail ou Telegram dans une table d’application.

### Utiliser ultérieurement la CLI pour pousser le schéma

Le projet cloud possède six entrées de migration, tandis que l’ancienne archive locale et le dépôt GitHub n’ont pas une baseline complète identique. La migration initiale divergente de cette ancienne archive est exclue du dépôt et du ZIP mis à jour. **Ne lancez pas `supabase db push` sur le projet cloud.** Il faudra d’abord récupérer une baseline contrôlée (`supabase db pull --remote`), comparer chaque migration et relire le plan de déploiement. N’utilisez `supabase migration repair` que si le schéma réel correspond intégralement à la migration concernée.

La base locale et le projet cloud sont séparés. Le seed ne contient que des statistiques neutres à zéro : il ne crée ni faux client ni faux achat. Les plans doivent être ajoutés par l’admin avec un vrai fichier PDF avant publication.

## 5. Configurer les intégrations externes

### SasPay.me — paiement des plans

L’intégration utilise le checkout hébergé officiel; le montant est toujours relu dans Supabase, pas pris depuis le navigateur. Une redirection de retour ne prouve rien : le backend vérifie le statut auprès de SasPay et les webhooks sont authentifiés et dédupliqués avant tout téléchargement ou livraison.

1. Demandez au compte marchand SasPay une clé avec les droits `PAYIN`, d’abord sandbox, puis production.
2. En sandbox, configurez `SASPAY_API_KEY` avec une clé test, le base URL sandbox et un secret webhook distinct.
3. Dans le tableau de bord marchand, configurez l’URL de webhook `https://<votre-hôte>/api/webhooks/saspay` et les événements `transaction.success` et `transaction.failed` (et l’événement d’annulation si proposé). Copiez le secret de signature correspondant dans `SASPAY_WEBHOOK_SECRET`.
4. Testez les réponses du checkout, retours annulés, paiements réussis, webhook rejoué, mauvais montant/devise/signature et email de livraison. Ne testez pas avec une clé live.
5. Avant lancement, faites confirmer par SasPay les réseaux activés au Cameroun, les exigences de compte, frais, procédure de remboursement, événements exacts et statut de transaction attendu. La documentation actuellement consultée ne décrit pas de route API de remboursement.

Documentation officielle : [introduction](https://docs.saspay.me/api-reference/introduction), [checkout](https://docs.saspay.me/api-reference/payments/checkout-create), [statut checkout](https://docs.saspay.me/api-reference/payments/checkout-status), [vérification](https://docs.saspay.me/api-reference/payments/verify), [webhooks](https://docs.saspay.me/api-reference/webhooks), [pays et réseaux](https://docs.saspay.me/api-reference/reference/formats).

### Chaîne YouTube

Les réalisations sont lues depuis le flux RSS public de la chaîne configurée avec `YOUTUBE_CHANNEL_ID`; aucune clé API YouTube n’est utilisée. La page vérifie les changements toutes les cinq secondes et le cache serveur expire au même intervalle. YouTube contrôle toutefois le moment où son flux reflète une publication ou une suppression; il ne s’agit pas d’une garantie de propagation en cinq secondes. Le flux RSS expose les entrées récentes (généralement jusqu’à 15), contrairement à un catalogue exhaustif. Les vidéos intégrées utilisent YouTube, dont les propres échanges réseau et règles de confidentialité s’appliquent.

### Telegram Bot API

Créez un bot via [BotFather](https://core.telegram.org/bots/features#botfather), ajoutez-le au chat privé prévu et obtenez le `chat_id` correspondant. Définissez `TELEGRAM_BOT_TOKEN` et `TELEGRAM_CHAT_ID` sur le serveur uniquement. Le site n’accepte pas de chat ID transmis par un visiteur. Testez une demande sans données réelles avant l’ouverture publique; le message contient des coordonnées et doit rester accessible seulement aux personnes autorisées.

Documentation : [Bot API](https://core.telegram.org/bots/api), [sendMessage](https://core.telegram.org/bots/api#sendmessage), [limites](https://core.telegram.org/bots/faq).

### Gmail API / OAuth

Dans Google Cloud Console, activez Gmail API et créez les identifiants OAuth pour une application de serveur. Utilisez le scope minimal `https://www.googleapis.com/auth/gmail.send`, autorisez la boîte d’envoi, puis gardez client secret et refresh token dans les variables privées. Renseignez `GMAIL_SENDER` et `LEADS_NOTIFICATION_EMAIL`. L’admin offre un envoi de test individuel; il ne déclenche pas de campagne. En mode OAuth « Testing », Google peut faire expirer le refresh token après sept jours; l’usage public et la newsletter peuvent nécessiter des étapes de vérification supplémentaires. Pour une newsletter de volume, prévoyez un fournisseur dédié, des rebonds, désinscriptions et SPF/DKIM/DMARC.

Documentation : [envoyer un email](https://developers.google.com/workspace/gmail/api/guides/sending), [scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), [configuration OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [préparation production](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview).

## 6. Vérifications avant déploiement

À la racine du projet :

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Pour la base locale :

```bash
supabase start
supabase status
```

La création du schéma local avec les outils CLI n’a pas été validée dans cet environnement. Sur un projet local jetable, utilisez Supabase Studio et le script `supabase/schema.sql`; n’exécutez pas de reset ou de push cloud tant qu’une baseline complète n’est pas disponible.

Puis lancer `npm run dev` et parcourir manuellement les pages et flux principaux à la fois sur ordinateur et téléphone : navigation, images, formulaires, chargement des plans/actualités/vidéos, session admin, ajout d’un plan masqué, publication avec PDF, newsletter avec consentement, test Gmail, et demande de devis. Vérifiez que les demandes ne sont visibles que dans l’administration. Les flux SasPay doivent d’abord être testés en sandbox, avec paiements échoués/annulés et webhooks rejoués; ne jamais livrer un PDF pour un paiement non confirmé.

Avant la production : sauvegarder la base cloud; vérifier les policies et l’accès RLS avec des rôles non admin; activer HTTPS et configurer `SITE_URL` exactement sur l’origine publique; valider les logs pour ne pas y enregistrer de tokens, emails, numéros, payloads webhook ou clés; confirmer les mentions légales, conditions d’annulation/remboursement, politique de conservation/suppression des leads et conformité locale. Le dépôt ne purge pas encore automatiquement les demandes et commandes; définissez la durée de conservation avant lancement.

## 7. Dépôt GitHub

Le projet est synchronisé sur le dépôt existant [kodidarmk-crypto/LarocheConstruction](https://github.com/kodidarmk-crypto/LarocheConstruction), branche `main`. Le dépôt est public; seuls les fichiers du projet et de la migration sont publiés. Les fichiers `.env`, les dépendances générées et les secrets restent exclus. Pour les mises à jour suivantes, partez de ce dépôt et vérifiez `git status` avant chaque commit.

## 8. Connecter GitHub à Vercel et déployer

1. Dans Vercel, **Add New → Project**, importez le dépôt GitHub. Laissez le framework Next.js détecté; gardez le dossier racine du projet comme Root Directory. Vérifiez les commandes `npm run build` et `npm run start` si Vercel ne les détecte pas automatiquement.
2. Ajoutez les variables du tableau de la section 3 dans les environnements **Preview** et **Production**. Commencez par les clés SasPay sandbox dans Preview. Les variables modifiées nécessitent un nouveau déploiement.
3. Déployez d’abord un environnement de prévisualisation, inspectez les logs de build et testez les routes API. Les secrets Gmail, Telegram, SasPay live et service role ne doivent pas être présents dans les builds côté navigateur.
4. Configurez le webhook sandbox sur le domaine de preview si SasPay autorise les URLs de test accessibles publiquement. Utilisez un tunnel HTTPS contrôlé pour des tests locaux; ne désactivez jamais la vérification de signature.
5. Ne basculez SasPay en production qu’après test complet et validation des conditions commerciales. Placez alors les variables live uniquement dans Production, mettez `SITE_URL` sur le domaine final et configurez le webhook de production.

## 9. Acheter et relier `Larocheconstruction.com`

L’achat du nom de domaine est une action payante distincte; vérifiez sa disponibilité, son prix de renouvellement, le titulaire et les coordonnées de récupération auprès d’un registrar réputé avant de payer. Aucun achat de domaine n’est effectué par ce dépôt.

Après achat, ajoutez `Larocheconstruction.com` dans **Vercel → Project → Settings → Domains**. Ajoutez également `www.Larocheconstruction.com` si souhaité et choisissez un domaine canonique. Copiez les enregistrements DNS exacts affichés par Vercel dans le registrar (ne réutilisez pas des valeurs trouvées dans un ancien guide), attendez la propagation, puis vérifiez dans Vercel que le domaine est validé et que HTTPS est actif. Mettez ensuite à jour `SITE_URL`, l’URL de retour SasPay, le webhook et les origines autorisées Google OAuth, puis redéployez et refaites les tests.

## 10. Limites et prochaine étape vidéo

Le SQL, le code et les guides ne prouvent pas que les comptes externes ou les secrets sont valides. Le projet Supabase cloud a été restauré, audité et durci; son historique diffère de la migration initiale locale. SasPay sandbox, Gmail, Telegram, Vercel et le registrar restent à connecter ou configurer. Docker et la CLI Supabase ne sont pas disponibles dans cet environnement.

Quand les intégrations et le domaine seront terminés, envoyez le lien public et demandez la vidéo de visite complète. La vidéo sera générée séparément à partir du site accessible et de ses vrais parcours; elle n’est pas incluse dans cette migration.


## 11. Revue sécurité — 4 décembre 2026

Le correctif XSS, les tests locaux et la migration cloud de moindre privilège sont consignés dans [`docs/security-review.md`](docs/security-review.md). La migration Supabase `20261204222016_harden_api_grants_and_public_functions` a retiré les droits d’écriture et `TRUNCATE` excessifs des rôles API, déplacé `citext` vers `extensions` et `is_admin()` vers `private`. Les anciennes copies de l’archive peuvent contenir une migration initiale divergente; ne l’appliquez pas à la base cloud. Le ZIP mis à jour l’exclut. Les secrets Vercel/SasPay et les tests de paiement sandbox restent à configurer.

## 12. Référencement Google et Bing

Les bases SEO sont intégrées au site. Pour relier le vrai domaine à Vercel, vérifier le site dans Google Search Console et Bing Webmaster Tools, soumettre le sitemap et activer IndexNow, suivez [`docs/guide-seo.md`](docs/guide-seo.md). L’indexation et la position dans les résultats restent à la décision des moteurs; aucune première place n’est garantie.
