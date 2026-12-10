# Journal de décisions — Groupe : gambergerie (Envel RIGHINI, Dario BEISSMANN, Alban GIRARDI)

Langage et framework choisis : JavaScript (Node.js 22) avec Express 5
Base de données choisie : SQLite (module `node:sqlite` intégré à Node)

| Étape | Ce qu'on a décidé | Pourquoi | Ce qu'on a écarté |
|-------|-------------------|----------|-------------------|
| 0 | Node.js + Express + SQLite, un seul processus, une seule dépendance. | 5 routes et 5 000 commandes : un fichier SQLite et un serveur suffisent, et tout se lance avec deux commandes. | Microservices, Docker, PostgreSQL, un ORM : de la Lamborghini pour aller chercher le pain. |
| 0 | Quatre ressources : `orders`, `restaurants`, `payments`, `users`. Routes dans `openapi.yaml`. | Chaque besoin du sujet correspond à un nom et à un verbe HTTP, donc les URL se devinent. | Une route `/createOrder` ou `/pay` : le verbe serait dans l'URL. |
| 0 | Prix en centimes (entiers, champs en `_cents`), dates en ISO 8601 UTC (champs en `_at`). | L'unité est dans le nom du champ, donc pas de « 2490 € » comme dans le cas 8, et pas d'arrondi de nombres à virgule. | Prix en euros décimaux, timestamps Unix. |
| 0 | Contrat OpenAPI écrit avant le code. | Le contrat sert de référence au code, aux tests et aux preuves. | Un tableau Markdown : accepté, mais non exploitable par des outils. |
| 1 | Version dans l'URL : `/v1/...`. | C'est la forme la plus visible et la plus simple à expliquer à un client. | Version dans un en-tête : invisible dans un navigateur ou un journal. |
| 1 | La commande se crée sous le restaurant : `POST /v1/restaurants/{id}/orders`, réponse `201` + en-tête `Location`. | Le sujet dit « créer une commande dans un restaurant » : l'URL le dit aussi. | `POST /v1/orders` avec `restaurant_id` dans le corps. |
| 1 | Le client envoie des identifiants d'articles et des quantités ; le prix est lu dans la carte, côté serveur. | Si le client envoyait le prix, il pourrait le choisir. | Un prix transmis dans la requête. |
| 1 | 20 restaurants, 200 utilisateurs et 5 000 commandes générés par `src/seed.js`, avec un générateur aléatoire à graine fixe. | Les mêmes données à chaque lancement, donc des preuves reproductibles. | Des données saisies à la main ; un aléatoire différent à chaque fois. |
| 2 | Un seul format d'erreur, Problem Details (RFC 9457) : `type`, `title`, `status`, `detail`. Une seule fonction, `sendProblem`. | Le client n'écrit qu'un seul traitement d'erreur, et `detail` dit quoi corriger. | Un format par route ; un `200` avec `ok: false`. |
| 2 | 400 : JSON illisible ou identifiant mal formé. 404 : ressource absente. 422 : JSON lisible mais contenu refusé (panier vide, article inconnu, code promo inconnu). 409 : commande déjà payée. 429 : limite dépassée. | Le code dit qui est responsable et si réessayer a un sens. | Tout mettre en 400. |
| 3 | 20 éléments par défaut, 100 au maximum. | 20 remplit un écran ; 100 reste instantané pour la base. | Aucun maximum. |
| 3 | Pagination par curseur (l'identifiant de la dernière commande reçue). | La base repart directement de l'identifiant grâce à la clé primaire, alors qu'un offset l'oblige à parcourir toutes les lignes sautées. | Numéro de page / offset. |
| 3 | Si le client demande plus que le maximum, on plafonne et on renvoie `limit: 100`. | Le client continue de fonctionner et voit la limite appliquée dans la réponse. | Refuser avec un 400. |
| 4 | La clé est fabriquée par le client (en-tête `Idempotency-Key`), une par intention de paiement. | Seul le client sait que deux envois sont la même demande. | Une clé générée par le serveur : il ne peut pas reconnaître un renvoi. |
| 4 | La clé est rangée en base (table `idempotency_keys`) avec la réponse, pendant 24 h. | En base et pas en mémoire, pour survivre à un redémarrage et être partagée entre plusieurs serveurs. | Un simple tableau en mémoire. |
| 4 | Au deuxième envoi : la même réponse (même code, même corps), pas une erreur. | Le client qui réessaie a besoin de savoir que son paiement est passé. | Une erreur « déjà payé » sur la même clé. |
| 4 | Sans clé : `400` avec un message qui explique l'en-tête. | Accepter un paiement sans clé, c'est accepter le double débit. | Générer une clé à la place du client. |
| 4 | Paiement, changement de statut et enregistrement de la clé dans une seule transaction. | Soit les trois sont faits, soit aucun : pas de paiement sans clé mémorisée. | Trois écritures indépendantes. |
| 4 | Une commande déjà payée, avec une autre clé : `409`, sans nouveau paiement. | Une clé différente ne doit pas permettre de payer deux fois le même repas. « Une clé différente crée un nouveau paiement » se vérifie donc sur une autre commande. | Créer un second paiement sur la même commande. |
| 5 | Table `users` : `id`, `first_name`, `last_name`, `email`, `phone`, `password_hash`, `created_at`. Seuls `id` et `first_name` sortent. | L'écran du profil n'affiche que le prénom. | Renvoyer la ligne de la base. |
| 5 | Liste blanche à deux niveaux : la requête SQL ne lit que `id, first_name`, et une fonction `toUser` construit la réponse. | Une colonne ajoutée demain ne sort pas, parce que personne ne l'a listée. | `SELECT *` puis suppression des champs interdits. |
| 5 | Une commande ne contient que `user_id`, jamais l'utilisateur. | Aucune autre route ne doit renvoyer un utilisateur complet. | Embarquer l'objet `user` dans la commande. |
| 6 | On compte par clé d'API (`X-Api-Key`), à défaut par adresse IP. | Une école entière derrière une seule adresse IP ne doit pas partager un seul compteur. | L'adresse IP seule. |
| 6 | 100 requêtes par minute et par client, fenêtre fixe. | Un usage normal (ouvrir l'appli, lister, commander, payer) reste sous 20 requêtes par minute ; 100 laisse de la marge sans autoriser une boucle. | Une limite par seconde, trop sensible aux rafales légitimes. |
| 6 | Le compteur est le premier middleware, avant la lecture du corps et avant toute requête SQL. | Une requête refusée ne doit rien coûter à la base. | Un contrôle dans chaque route. |
| 6 | Réponse `429` avec `Retry-After` en secondes. | Le client sait quand revenir au lieu de réessayer en boucle. | Un 429 sans indication. |
| 6 | Compteur écrit à la main (`src/rateLimit.js`, moins de 40 lignes). | On sait expliquer chaque ligne. | Une bibliothèque, non nécessaire ici. |
| 7 | Ajout du champ facultatif `promo_code` à la création, et de `discount_cents` et `promo_code` dans les réponses. | Ce sont des ajouts : une ancienne appli n'envoie pas le champ et ignore les nouveaux. | Renommer `total_cents` en `final_price_cents`. |
| 7 | `total_cents` garde son sens : le prix à payer. Sans code promo, `discount_cents` vaut 0. | Une commande sans code promo se comporte exactement comme avant. | Changer le sens d'un champ existant. |
| 7 | Pas de version 2 : le contrat passe de 1.0.0 à 1.1.0. | Aucun changement n'est cassant ; une `/v2` ne servirait qu'à entretenir deux versions. | Une `/v2` par précaution. |
| 8 | Les tests retenus : double paiement, clé différente et clé absente, liste plafonnée, profil sans fuite, forme des erreurs (404, 422, 400), création avec et sans code promo, limite de requêtes, rafale de positions d'un livreur (ajouté à l'étape 9). | Chaque test protège une règle dont la casse coûte de l'argent ou des données. | Un test par route qui ne vérifie que le code 200. |
| 8 | Chaque test vérifie une valeur métier : le nombre de lignes dans `payments`, le nombre d'éléments reçus, la liste exacte des champs du profil, le montant de la remise. | Un test qui ne vérifie que le statut ne peut pas échouer (cas 9). | S'arrêter au code de statut. |
| 8 | Tests d'intégration sur une base SQLite en mémoire, avec l'outil de test intégré à Node. | Une seule commande (`npm test`), aucune dépendance, aucune donnée à nettoyer. | Jest et une base de test sur disque. |
| 9 | `PUT /v1/couriers/{courierId}/position` : une seule position par livreur, remplacée à chaque envoi. Contrat en 1.2.0. | « Où est le livreur ? » n'a qu'une réponse : la dernière. `PUT` dit « remplace », donc un renvoi après une coupure réseau ne crée rien de plus, sans clé d'idempotence. La route est un ajout : pas de version 2. | `POST /v1/couriers/{id}/positions` avec un historique : 1 ligne toutes les 5 s et par livreur, soit 17 280 lignes par jour et par livreur, que personne ne lit. |
| 9 | Un compteur propre à cette route, par livreur (l'identifiant dans l'URL) : 10 envois par 10 secondes. | Le rythme normal est de 2 envois par 10 secondes. 10 laisse passer un rattrapage après un tunnel, et arrête un téléphone qui envoie 50 positions par seconde dès la 11e. | Compter sur la limite générale de 100 par minute : le livreur emballé écrirait 100 fois en base avant d'être arrêté. |
| 9 | Ce compteur est placé avant le compteur général, avant la lecture du corps et avant toute requête SQL. | Un envoi refusé ne coûte qu'une lecture en mémoire : il ne touche pas la base et ne consomme pas le quota général. Les autres livreurs ont chacun leur compteur, donc ils ne sont pas ralentis (preuve : `preuves/etape9-livreur.txt`). | Un contrôle dans la route, après la lecture du corps et la recherche du livreur. |
| 9 | L'heure de la position (`recorded_at`) est celle du serveur. | Les horloges des téléphones ne sont pas fiables, et une seule horloge suffit pour dire quelle position est la dernière. | Une heure envoyée par le téléphone. |
| 9 | Limite connue : l'API n'a pas d'authentification, donc le livreur est identifié par l'URL. | Le sujet ne demande pas d'authentification. En production, le compteur serait indexé sur le jeton du livreur, et un livreur ne pourrait écrire que sa propre position. | Ajouter une authentification pour le bonus seul. |

## Étape 3 — La requête envoyée à la base

Pour `GET /v1/orders` (page par défaut de 20) :

```sql
SELECT id, user_id, restaurant_id, status, total_cents, discount_cents, promo_code, created_at
FROM orders
WHERE id > 0
ORDER BY id
LIMIT 21;
```

On lit 21 lignes pour en renvoyer 20 : la 21e sert uniquement à savoir s'il existe une page suivante. Pour `limit=100000`, la requête se termine par `LIMIT 101`. Le plan d'exécution (dans `preuves/etape3-pagination.txt`) montre que SQLite utilise la clé primaire et ne parcourt pas la table.

## Étape 6 — Et si l'API tourne sur 3 serveurs ?

Le compteur est en mémoire dans chaque processus. Avec 3 serveurs derrière un répartiteur de charge, chaque serveur compte seulement les requêtes qu'il reçoit : un client peut faire jusqu'à 300 requêtes par minute au lieu de 100, et un redémarrage remet son compteur à zéro. Pour que la limite reste vraie, le compteur doit être partagé : soit dans un stockage commun aux 3 serveurs (Redis, avec une clé par client qui expire à la fin de la fenêtre), soit devant eux, dans la passerelle d'API (bloc 4). L'interface de `createRateLimiter` ne change pas : seul l'endroit où le compteur est rangé change.
