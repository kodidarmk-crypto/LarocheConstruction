# Revue sécurité — Laroche Construction

**Date :** 5 décembre 2026
**Périmètre :** projet Next.js remis par le propriétaire, routes API, scripts du navigateur, migrations Supabase, dépendances et contrôles SQL sur le projet Supabase `irvpphhsljmhajxoasob`. Cette revue n’est ni un test d’intrusion complet ni une certification.

## Résultats locaux

Une injection HTML potentielle a été repérée dans le questionnaire de projet : des noms, catégories, descriptions et chemins d’image provenant des plans étaient intégrés dans `innerHTML` sans échappement. Le rendu échappe maintenant ces champs. Les URL sociales administrables sont limitées à HTTPS et échappées avant leur insertion dans le HTML. Les scripts source et leurs copies dans `public/` sont synchronisés.

Les tests de régression statiques couvrent notamment l’échappement des champs dynamiques, les liens HTTPS, le contrôle d’origine des requêtes, les sessions administrateur, les signatures et l’ancienneté des webhooks SasPay, l’isolation RLS attendue par le code et les en-têtes HTTP.

Derniers résultats enregistrés pour la version locale :

- `npm run typecheck` : réussi.
- `npm test` : 11 tests réussis, 0 échec.
- `npm run build` : réussi.
- `npm audit --omit=dev` : aucune vulnérabilité de dépendance de production signalée.
- Smoke test HTTP local : `/api/health` répond; un `POST /api/plan-orders` sans en-tête `Origin` est rejeté en `403`; les en-têtes `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` et `Content-Security-Policy` sont présents.

Aucun fichier `.env.local` contenant des identifiants réels n’était présent dans l’archive. Aucun secret n’a été ajouté au dépôt ou au ZIP.

## Newsletter : inscription et désinscription

Les formulaires projet et commande transmettent l’inscription seulement après consentement explicite; l’API refuse les inscriptions sans `consent: true`, applique une limite de fréquence et conserve la source, l’horodatage et la version du consentement. L’email de confirmation inclut un lien porteur d’un jeton individuel. La nouvelle page demande l’adresse et une case obligatoire; lorsqu’un jeton est fourni, l’API vérifie qu’il correspond à cette adresse et le neutralise après usage.

Le lien générique de la politique de confidentialité suit aussi le parcours email + case de confirmation, sans jeton. Ce mode correspond à la demande du propriétaire, mais une personne connaissant l’adresse d’un abonné peut provoquer sa désinscription et la réponse distingue une adresse absente; une limite de fréquence réduit les tentatives sans éliminer ce risque. Les messages nécessaires aux commandes et demandes de projet ne sont pas désinscrits. Aucun envoi groupé de campagnes n’est actuellement présent, et aucun email réel ni appel HTTP avec compte client n’a été testé.

## Supabase après durcissement

Le projet **Laroche Construction**, référence `irvpphhsljmhajxoasob` en région `eu-west-1`, a été restauré et son état a été observé `ACTIVE_HEALTHY`. Les quatre migrations précédentes du cloud sont `202610140001`, `20261112135908`, `20261118085012` et `20261118085100`. La migration corrective `20261204222016_harden_api_grants_and_public_functions` a ensuite été appliquée sans toucher aux données métier. L’historique cloud est différent de la migration initiale contenue dans l’archive; **ne pas appliquer cette migration initiale divergente au projet existant**.

La migration retire à `PUBLIC`, `anon` et `authenticated` les droits larges sur les relations et séquences du schéma `public`, ainsi que les droits de colonnes préexistants. Elle rétablit uniquement des lectures `SELECT` nécessaires aux vues publiques et à quelques colonnes de statistiques et de contenus publiés. Les quatre vues `public_plans`, `public_news`, `public_videos` et `public_social_links` conservent `security_invoker=true`. Les colonnes servant aux filtres de publication ou d’activation sont accessibles aux rôles API, sans exposer de droits d’écriture.

Les vérifications post-migration montrent qu’`anon` et `authenticated` n’ont plus `INSERT`, `UPDATE`, `DELETE` ou `TRUNCATE` sur les relations publiques inspectées. Les accès `SELECT` aux vues prévues fonctionnent. Un test sous le rôle `authenticated` a lu les plans publiés sans erreur, ce qui vérifie aussi que la politique RLS peut évaluer le helper déplacé. Le rôle serveur `service_role` conserve ses droits nécessaires aux handlers Next.js; ceux-ci restent côté serveur et utilisent cette clé privilégiée.

L’extension `citext` a été déplacée de `public` vers `extensions`. La fonction `public.is_admin()` a été déplacée vers `private`, conserve son comportement `SECURITY DEFINER` et a maintenant un `search_path` vide. L’exécution est refusée à `anon` et conservée pour `authenticated` afin que les politiques RLS continuent de fonctionner. Le test de lecture sous `authenticated` a réussi.

Les privilèges par défaut ont été durcis pour les objets `public` créés par `postgres`, propriétaire des tables applicatives et rôle utilisé par la migration. Le rôle système Supabase `supabase_admin` n’est pas modifiable depuis cette connexion de projet; ses ACL par défaut restent donc gérées par la plateforme et doivent être considérées comme une limite résiduelle pour de futurs objets créés par ce rôle. Les objets applicatifs actuels inspectés appartiennent à `postgres` et leurs droits effectifs ont été contrôlés après migration.

Les contrôles ont porté sur les privilèges, métadonnées, définitions de vues et politiques RLS. Un essai avec des rôles SQL a été réalisé, mais aucun appel HTTP avec une clé `anon` publique réelle et un JWT de compte de test n’a été exécuté. Aucun contenu privé n’a été lu et aucune donnée métier n’a été modifiée ou supprimée.

## Alertes restant à traiter

Après la migration, le Security Advisor ne signale plus les privilèges excessifs sur les tables inspectées ni l’exposition de `is_admin()` dans `public`. Il signale encore :

- **Protection contre les mots de passe compromis désactivée.** Supabase Auth peut refuser les mots de passe connus comme compromis; le réglage se gère dans Auth et dépend de l’offre du projet [2]. Il n’a pas été modifié.
- **Quatre tables RLS sans politique :** `private.admin_pin_credentials`, `private.api_rate_limits`, `public.analytics_events` et `public.project_request_receipts`. RLS activée sans politique signifie refus par défaut pour les rôles ordinaires; les routes serveur accèdent aux données au moyen de `service_role`. Il faut conserver ce comportement fermé, sauf besoin documenté.

Les contrôles de santé et de performance Supabase ne remplacent pas l’analyse des chemins d’accès applicatifs. Les politiques et l’accès de stockage privé doivent encore être testés avec des JWT de test dans un environnement Preview.

## SasPay, Vercel et déploiement

Le dépôt contient les routes Next.js et le parcours SasPay hébergé. Le serveur recalcule le prix depuis le catalogue, le retour navigateur ne suffit pas à confirmer un paiement et le code vérifie le webhook avant validation. Cela confirme la présence de logique locale, pas le fonctionnement du compte marchand ou des secrets.

Aucun identifiant SasPay ou Vercel n’est configuré dans le projet remis. Aucun paiement sandbox avec des identifiants marchands et aucun déploiement Vercel n’ont été effectués. Les secrets `SUPABASE_SERVICE_ROLE_KEY`, `SASPAY_API_KEY` et `SASPAY_WEBHOOK_SECRET` doivent rester côté serveur et être configurés séparément pour Preview et Production. Avant toute clé live, tester les paiements réussis, échoués et annulés, les signatures invalides ou rejouées, le montant et la devise, la livraison des fichiers privés, ainsi que les logs sans données sensibles.

## Suite avant lancement

1. Configurer les secrets uniquement dans les environnements Vercel correspondants; commencer avec SasPay sandbox en Preview.
2. Tester les routes avec des clés publiques et des JWT de test `anon`/`authenticated`, puis tester les paiements sandbox et le webhook de bout en bout.
3. Activer la protection des mots de passe compromis si l’offre Supabase le permet.
4. Garder la migration initiale du ZIP séparée de l’historique cloud; ne pas lancer `supabase db push` sur la base existante avant une baseline et une réconciliation des migrations.
5. Vérifier les fichiers privés, les règles de rétention et de suppression des demandes, les logs, les mentions légales et les conditions commerciales avant production.

## Références

[1]: https://www.postgresql.org/docs/current/ddl-rowsecurity.html "PostgreSQL — Row Security Policies"
[2]: https://supabase.com/docs/guides/auth/password-security "Supabase — Password security"
[3]: https://supabase.com/docs/guides/database/postgres/row-level-security "Supabase — Row Level Security"
[4]: https://supabase.com/docs/guides/database/database-linter "Supabase — Database Linter"
[5]: https://supabase.com/docs/guides/observability/advisors "Supabase — Advisors"
