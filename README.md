# API Miamzy

API de livraison de repas du TP « Diagnostiquer, puis construire » (Web services, bloc 1).

## Prérequis

Node.js 22.5 ou plus récent. Aucune base à installer : SQLite est intégré à Node.

## Lancer l'API

```bash
npm install
```

```bash
npm start
```

L'API écoute sur http://localhost:3000. Au premier lancement, la base `data/miamzy.db` est créée et remplie avec 20 restaurants, 200 utilisateurs, 50 livreurs et 5 000 commandes.

Pour repartir d'une base neuve :

```bash
npm run seed
```

Variables d'environnement facultatives : `PORT`, `DB_FILE`, `RATE_LIMIT_MAX` (100), `RATE_LIMIT_WINDOW_MS` (60000).

## Lancer les tests

```bash
npm test
```

Les tests utilisent une base en mémoire : ils ne touchent pas à `data/miamzy.db` et n'ont pas besoin que l'API soit lancée.

## Les routes

| Besoin | Route |
|--------|-------|
| Lister les commandes | `GET /v1/orders?limit=20&cursor=...` |
| Consulter une commande | `GET /v1/orders/{orderId}` |
| Créer une commande dans un restaurant | `POST /v1/restaurants/{restaurantId}/orders` |
| Payer une commande | `POST /v1/orders/{orderId}/payments` avec l'en-tête `Idempotency-Key` |
| Consulter le profil d'un utilisateur | `GET /v1/users/{userId}` |
| Enregistrer la position d'un livreur (bonus) | `PUT /v1/couriers/{courierId}/position` |

Le détail (champs, unités, erreurs) est dans `openapi.yaml`.

Exemple :

```bash
curl -i -X POST http://localhost:3000/v1/restaurants/1/orders -H "Content-Type: application/json" -d '{"user_id":7,"items":[{"menu_item_id":1,"quantity":2}],"promo_code":"BIENVENUE10"}'
```

Codes promo disponibles : `BIENVENUE10` (10 %) et `MIAM20` (20 %).

## Refaire les preuves

Avec l'API lancée dans un autre terminal :

```bash
sh scripts/preuves.sh
```

La boucle de 200 requêtes de l'étape 6, seule :

```bash
npm run burst
```

La rafale de 50 positions de l'étape 9, seule :

```bash
npm run courier-burst
```

## Contenu du dépôt

| Fichier | Rôle |
|---------|------|
| `REPONSES.md` | Partie 1 : les études de cas |
| `openapi.yaml` | Le contrat de l'API |
| `DECISIONS.md` | Le journal de décisions |
| `PROMPTS.md` | Le journal de prompts |
| `preuves/` | Une preuve par étape |
| `src/` | Le code de l'API |
| `test/` | Les tests automatiques |
| `scripts/` | La boucle de 200 requêtes, la rafale de positions et le script des preuves |
