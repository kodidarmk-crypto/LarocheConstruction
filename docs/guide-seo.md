# Guide SEO de Laroche Construction

Le dépôt contient maintenant les bases techniques du référencement : métadonnées distinctes, balises canoniques liées au domaine réel, `robots.txt`, sitemap XML, vérification Search Console et Bing, balisage `Organization` et notifications IndexNow pour les contenus modifiés. Pour les activer en production, le propriétaire doit d’abord définir le domaine public exact et vérifier le site dans les outils des moteurs. Google ne garantit aucune première position : un sitemap aide à découvrir les pages, mais ne garantit ni leur indexation ni leur classement. [1] [2] [3]

## Ce qui est déjà préparé

Les 17 pages publiques indexables ont chacune un titre, une description et un H1. Les pages d’administration, de désinscription, de téléchargement et le détail d’actualité chargé côté navigateur portent `noindex` et ne figurent pas dans le sitemap.

À chaque build de production, le script SEO utilise `SITE_URL` pour générer les URL canoniques et les aperçus de partage. Le backend sert `robots.txt` et `sitemap.xml`. La page d’accueil reçoit un balisage `Organization` basé sur les coordonnées visibles du site. Le balisage `LocalBusiness` n’est pas ajouté : l’adresse actuellement publiée, « Makepe, Douala, Cameroun », ne fournit pas l’adresse complète.

Dans **Administration → État des intégrations**, les statuts affichent si le domaine, les jetons Google et Bing, et la clé IndexNow sont configurés. Le panneau ne révèle pas les valeurs des variables.

## 1. Choisir le domaine canonique

Décidez quelle adresse sera la principale, avec ou sans `www`. Par exemple, choisissez soit `https://www.votre-domaine.cm`, soit `https://votre-domaine.cm`. Remplacez cet exemple par le domaine réellement relié à Vercel. Utilisez toujours cette même origine dans les outils de recherche et dans `SITE_URL`.

Dans Vercel, reliez le domaine au projet et vérifiez que le certificat HTTPS est actif. Si le domaine Vercel `*.vercel.app` reste l’adresse publique, utilisez son URL exacte. Évitez les adresses locales, les URL en HTTP et les chemins comme `/page` dans `SITE_URL`.

Dans **Vercel → Project → Settings → Environment Variables**, ajoutez les variables ci-dessous pour l’environnement **Production** :

```text
SITE_URL=https://votre-domaine.cm
GOOGLE_SITE_VERIFICATION=
BING_SITE_VERIFICATION=
INDEXNOW_API_KEY=
```

Les deux jetons de vérification et la clé IndexNow restent vides jusqu’à leur obtention dans les étapes suivantes. Les variables de Preview ne doivent pas utiliser le domaine canonique de production pour indexer l’aperçu. Le build de Preview ajoute `noindex` et ferme l’exploration. Ne collez aucune vraie valeur dans `.env.example` et ne commitez jamais `.env.local`.

Après avoir défini le domaine, lancez `npm run seo:generate` pour appliquer les métadonnées localement. La commande `npm run build` lance aussi ce générateur automatiquement. En production, le build échoue volontairement si `SITE_URL` manque ou ne correspond pas à une origine HTTPS.

## 2. Enregistrer le site dans Google Search Console

Ouvrez [Google Search Console](https://search.google.com/search-console) et ajoutez la propriété du domaine. La propriété **Domaine** inclut les variantes HTTP/HTTPS et les sous-domaines; elle se vérifie par DNS. La propriété **Préfixe d’URL** peut être vérifiée avec la balise HTML que le site sait générer. Google exige une validation de propriété et vérifie périodiquement que le jeton demeure présent. [4]

Pour la vérification par balise, choisissez la méthode **Balise HTML**. Copiez uniquement la valeur du champ `content` dans `GOOGLE_SITE_VERIFICATION`, enregistrez la variable Vercel Production, puis redéployez. Revenez ensuite dans Search Console et cliquez sur **Valider**. Si vous utilisez la méthode DNS, ajoutez l’enregistrement TXT chez le registrar et attendez que Google le détecte; le jeton HTML peut alors rester vide.

Une fois la propriété validée, ouvrez **Sitemaps** et soumettez :

```text
https://votre-domaine.cm/sitemap.xml
```

Remplacez le domaine d’exemple par l’adresse canonique choisie. Vérifiez que le sitemap indique un état réussi et que ses URL utilisent toutes le même hôte HTTPS. Google précise qu’un sitemap facilite la découverte des URL, sans garantir leur exploration ou leur indexation. [3] [5]

Avec **Inspection de l’URL**, vérifiez la page d’accueil, les services, le contact, les plans et les réalisations. Après validation du contenu, vous pouvez demander l’indexation des pages importantes. Une demande ne garantit pas leur présence dans les résultats; le traitement peut prendre plusieurs jours ou davantage. Consultez ensuite les rapports **Pages** et **Résultats de recherche** pour suivre l’indexation, les impressions, les clics et les requêtes. [6]

## 3. Ajouter Bing et activer IndexNow

Ouvrez [Bing Webmaster Tools](https://www.bing.com/webmasters). Ajoutez le même domaine canonique et terminez la vérification proposée. Si Bing affiche une balise `msvalidate.01`, copiez sa valeur dans `BING_SITE_VERIFICATION`, enregistrez-la dans Vercel Production et redéployez. Vous pouvez également importer les données de Search Console lorsque Bing vous le propose. Ajoutez ensuite le sitemap `https://votre-domaine.cm/sitemap.xml` dans les paramètres de sitemap Bing. [7]

IndexNow avertit les moteurs participants lorsqu’une URL change. Il n’oblige pas ces moteurs à explorer ou indexer la page. Pour l’activer, générez une clé hexadécimale de 32 caractères avec `openssl rand -hex 16`, puis enregistrez-la comme `INDEXNOW_API_KEY` dans Vercel Production. Redéployez le site.

Le build publie automatiquement un fichier texte à la racine, à l’adresse `https://votre-domaine.cm/<clé>.txt`. Ouvrez cette adresse et vérifiez que son contenu correspond à la clé. Quand un administrateur publie, modifie ou masque un plan ou une actualité, le backend signale la page de catalogue concernée à IndexNow. Vérifiez les URL reçues dans Bing Webmaster Tools. Ce signal n’est ni une preuve d’indexation ni un raccourci garanti vers les résultats de recherche. [8]

## 4. Compléter le référencement local

Si Laroche Construction est admissible à une fiche d’établissement, revendiquez ou créez le profil dans [Google Business Profile](https://www.google.com/business/). Utilisez le nom réel de l’entreprise et choisissez la catégorie qui décrit le mieux son activité. Renseignez un numéro, des horaires et une adresse ou une zone de service exacts. Ne publiez pas d’adresse résidentielle si elle ne doit pas être présentée au public.

Les résultats locaux dépendent notamment de la pertinence, de la distance et de la notoriété. Une fiche complète et cohérente avec le site aide les clients à trouver l’entreprise, mais ne permet pas de choisir sa position dans les résultats. [9]

Avant d’ajouter des données structurées `LocalBusiness`, demandez au propriétaire de confirmer l’adresse physique complète, la catégorie, les horaires et les coordonnées. Google demande un nom et une adresse pour l’éligibilité de ce type de résultat enrichi, et le balisage doit refléter le contenu visible. Une donnée structurée valide ne garantit pas l’affichage d’un résultat enrichi. [10]

## 5. Renforcer les pages et le contenu

Présentez chaque service avec des informations concrètes : les types de travaux réalisés, les villes réellement desservies, les étapes d’un projet et les coordonnées de contact. Ajoutez des pages de réalisations originales avec des photos autorisées, une légende descriptive, le lieu et la nature des travaux. Reliez les pages entre elles avec des liens explicites. Google recommande un contenu utile, original et rédigé pour les visiteurs; les extraits de résultats peuvent provenir du texte de la page plutôt que de la meta description. [1] [2]

Les fiches de plans et les actualités sont chargées dans le navigateur depuis Supabase. La page de détail d’actualité est donc exclue de l’index pour l’instant. Pour faire apparaître chaque plan ou actualité sur son propre sujet, il faudra créer des URL stables et lisibles, avec le contenu, un titre, une description et un H1 présents dans le HTML initial. Chaque fiche devra répondre avec un vrai statut 404 si l’élément n’existe pas. Le sitemap pourra alors être étendu à ces fiches publiques.

N’ajoutez pas d’avis, d’adresse, d’horaires, de chantier ou de certification qui ne soient pas réels. Évitez de répéter artificiellement des villes et mots-clés dans les pages. Vérifiez chaque mois les erreurs d’indexation et les requêtes qui génèrent des visites dans Search Console et Bing Webmaster Tools.

## Références

[1]: https://developers.google.com/search/docs/fundamentals/seo-starter-guide "SEO Starter Guide"
[2]: https://developers.google.com/search/docs/appearance/snippet "Control your snippets in search results"
[3]: https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview "Learn about sitemaps"
[4]: https://support.google.com/webmasters/answer/9008080?hl=en "Verify your site ownership"
[5]: https://support.google.com/webmasters/answer/7451001?hl=en "Sitemaps report"
[6]: https://support.google.com/webmasters/answer/9012289?hl=en "URL Inspection tool"
[7]: https://www.bing.com/webmasters/about "Bing Webmaster Tools"
[8]: https://www.bing.com/indexnow/getstarted "How to add IndexNow to your website"
[9]: https://support.google.com/business/answer/7091?hl=en "Tips to improve your local ranking on Google"
[10]: https://developers.google.com/search/docs/appearance/structured-data/local-business "Local business structured data"
