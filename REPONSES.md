# Études de cas — Groupe : gambergerie (Envel RIGHINI, Dario BEISSMANN, Alban GIRARDI)

## Cas 1

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| Le verbe est dans l'URL, chaque route a son style, et la méthode HTTP ne correspond pas à l'action. | **Prix** : rien ne se devine, donc chaque nouveau développeur perd environ 2 jours à tout demander. | Règle 1 : des noms dans l'URL, l'action dans le verbe HTTP. |

**Notre correction :**

```
GET     /v1/students
DELETE  /v1/students/4
GET     /v1/notes
PATCH   /v1/notes/{id}
GET     /v1/students/4/notes
```

**Le danger de la dernière ligne :** un GET qui supprime. Un GET est censé ne rien modifier, donc un robot, un préchargement du navigateur ou un lien piégé ouvert par un professeur connecté peut effacer les notes de l'élève 4 sans que personne l'ait voulu.

## Cas 2

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| L'API répond 200 alors que la réservation a échoué. | **Prix** : l'appli se fie au code 200 et affiche « confirmée », donc deux personnes se présentent pour la place F7 : remboursement, support, avis 1 étoile. | Règle 2 : le code HTTP dit la vérité, le message dit quoi faire. |

**Notre correction :**

```
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "title": "Place déjà réservée",
  "status": 409,
  "detail": "La place F7 vient d'être réservée. Choisissez une autre place."
}
```

**`E42` :** probablement « place déjà prise », mais seul le développeur back le sait. Ni le développeur de l'appli ni le spectateur ne peuvent le deviner, donc ce code ne sert à personne.

## Cas 3

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| La route renvoie toute la table alors que l'écran affiche 12 produits. | **Scalabilité** : 80 000 lignes lues pour 12 affichées ; pendant les 9 secondes de lecture, la base est bloquée pour tous les autres visiteurs. | Règle 3 : jamais de liste sans limite. |

**Notre correction :**

```
GET /v1/products?limit=12

HTTP/1.1 200 OK

{
  "data": [ ...12 produits... ],
  "next_cursor": "abc"
}
```

**Si le front demande 500 000 produits :** l'API plafonne à son maximum (100) et renvoie 100 produits, parce que c'est le serveur qui protège la base, pas le client.

## Cas 4

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| Le serveur ne reconnaît pas qu'une requête renvoyée est la même demande, donc il crée un don et débite à chaque envoi. | **Prix** : 60 € débités au lieu de 20, soit 40 € à rembourser, plus les frais bancaires et la confiance perdue. | Règle 4 : rejouer une requête ne doit jamais rejouer l'effet (idempotence). |

**Notre correction :**

1. **L'appli** génère une clé unique (UUID) au moment où Léa valide, et l'envoie dans l'en-tête `Idempotency-Key`. Si elle réessaie, elle renvoie la même clé.
2. **Premier envoi** : la clé est inconnue, le serveur l'enregistre, crée le don, débite, mémorise la réponse et renvoie `201`.
3. **Deuxième envoi** : la clé est déjà connue, le serveur ne refait rien et renvoie la réponse mémorisée. Aucun nouveau débit.

**L'ordre des opérations :** le don est enregistré avant le débit. Si le débit échoue, le don reste en base : la cagnotte affiche 20 € que personne n'a payés. Il faut débiter d'abord, ou créer le don en « en attente » et ne le valider qu'après le débit.

## Cas 5

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| L'API renvoie toute la ligne de la base pour afficher un prénom et une note. | **Sécurité** : une boucle sur les identifiants aspire l'adresse, le téléphone et l'IBAN de tous les conducteurs. RGPD : jusqu'à 20 M€ ou 4 % du chiffre d'affaires. | Règle 5 : l'API ne renvoie que ce que l'écran affiche. |

**Notre correction :**

| Visible par tous | Réservé au conducteur | Ne sort jamais |
|------------------|-----------------------|----------------|
| `id`, `firstName`, `rating` | `phone`, `homeAddress`, `iban`, `licenseNumber` | `passwordHash` |

```json
{ "id": 12, "firstName": "Samir", "rating": 4.8 }
```

**« Le front ne les affiche pas » :** ce n'est pas une protection, parce que les données ont déjà quitté le serveur. N'importe qui les lit dans l'onglet Réseau du navigateur.

## Cas 6

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| Chaque requête déclenche un appel payant, et rien ne limite le nombre de requêtes par client. | **Prix** : un visiteur qui laisse la page ouverte 1 h fait 3 600 appels, soit 7,20 €. Avec 1 000 visiteurs : 7 200 € l'heure. | Règle 6 : toute API a un compteur à l'entrée. |

**Notre correction :**

- **Qui est compté** : chaque partenaire, identifié par une clé d'API.
- **Limite** : 60 requêtes par minute et par clé.
- **Au-delà** : `429 Too Many Requests` avec `Retry-After: 30`, sans appeler le fournisseur.

**Limite par adresse IP et école de 800 étudiants :** ils partagent le même compteur, donc les premiers épuisent le quota et tous les autres sont bloqués sans avoir rien fait. Il faut compter par clé d'API ou par utilisateur.

**La météo ne change pas toutes les secondes :** il faut un cache. En gardant la réponse 10 minutes par ville, on paie 144 appels par jour pour Lyon au lieu d'un par requête.

## Cas 7

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| Des changements cassants ont été livrés dans la version 1, alors que 200 000 applis installées attendent l'ancienne forme. | **Prix** : solde vide et virements refusés sur les anciennes applis, 4 000 appels au support en un jour, et plusieurs jours avant qu'un correctif passe les stores. | Règle 7 : on ajoute, on ne casse pas ; sinon, nouvelle version. |

| Ligne | Verdict | Pourquoi |
|-------|---------|----------|
| 1. Ajout de `currency` | Non cassant | L'ancienne appli ignore un champ qu'elle ne connaît pas. |
| 2. `balance` renommé | Cassant | Elle lit `balance`, qui n'existe plus : solde vide. |
| 3. Suppression de `iban` | Cassant | L'écran RIB ne reçoit plus le champ. |
| 4. `reason` obligatoire | Cassant | Elle ne l'envoie pas, donc tous ses virements sont refusés. |
| 5. Nouvelle route | Non cassant | Personne ne l'appelait avant. |

**Notre correction :**

- **Version 1** : lignes 1 et 5 uniquement.
- **Version 2** (`/v2`) : lignes 2, 3 et 4.
- **La version 1** reste en service, avec une date de fin annoncée (en-tête `Sunset`), le temps que les utilisateurs mettent à jour.

**Ligne 2 sans rien casser :** ajouter `availableBalance` à côté de `balance`, avec la même valeur. Les anciennes applis lisent l'ancien champ, les nouvelles le nouveau.

## Cas 8

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| Aucun contrat écrit : front et back ont codé chacun leur idée de l'API à partir d'un message approximatif. | **Prix** : trois semaines d'écrans à reprendre, et un prix affiché 100 fois trop élevé (« 2490 € » pour 24,90 €). | Règle 8 : le contrat d'abord, le code ensuite. |

**Notre correction :**

Un contrat OpenAPI écrit à deux le premier jour, dans le dépôt Git. Pour cette route, il précise le nom, le type, l'unité et le format de chaque champ :

```
GET /v1/orders/{id}  → 200
  id           : entier
  amount_cents : entier, prix en centimes d'euro (ex. 2490)
  created_at   : texte, date ISO 8601 (ex. "2026-11-18T11:06:40Z")
Erreur : 404 si la commande n'existe pas
```

**Les malentendus :**

1. Le nom du prix : `price` annoncé, `amount_cents` envoyé.
2. L'unité du prix : euros attendus, centimes reçus.
3. Le nom de la date : `date` annoncé, `created` envoyé.
4. Le format de la date : texte attendu, timestamp reçu.
5. Le renommage de lundi a été annoncé à Karim, pas à Sarah.

## Cas 9

| Où est le problème ? | Quel dégât ? (prix, sécurité, scalabilité) | Quel principe du cours ? |
|----------------------|---------------------------------------------|--------------------------|
| Le test ne vérifie que le code 200, jamais le montant : il ne peut pas échouer à cause du calcul. | **Prix** : 4,50 € perdus par panier de 50 €. Sur 1 000 commandes par mois pendant deux mois : 9 000 €. | Règle 9 : ce qui n'est pas testé est déjà cassé. |

**Notre correction :**

```javascript
test('le panier applique la remise de 10 %', async () => {
  const res = await api.post('/v1/carts/7/checkout', { promoCode: 'BIENVENUE10' });
  expect(res.status).toBe(200);
  expect(res.body.totalCents).toBe(4500);
});
```

**Deux autres cas à tester :**

1. Sans code promo : le total reste à 50 €.
2. Avec un code invalide ou expiré : erreur 422 et aucune remise.

## Cas 10

**1. Les problèmes**

| # | Problème | Principe |
|---|----------|----------|
| A | Verbe dans l'URL, identifiant en paramètre, pas de version. | Règle 1 |
| B | Identifiant inconnu : la route plante au lieu de répondre 404. | Règle 2 |
| C | Toutes les commandes renvoyées d'un coup (3 000 pour un client fidèle). | Règle 3 |
| D | L'objet `user` complet sort : e-mail, téléphone, hash du mot de passe. | Règle 5 |
| E | Aucun compteur : on peut parcourir tous les identifiants en boucle. | Règle 6 |
| F | N'importe qui lit les commandes d'un autre en changeant `id`. | Sécurité (règle 5) |

**2. Si l'identifiant n'existe pas**

1. `findById` renvoie `null`.
2. `user.id` lève une erreur, parce qu'on lit une propriété de `null`.
3. La dernière ligne n'est jamais exécutée : le client reçoit un 500 au lieu d'un 404.

**3. Notre classement**

1. **D et F** : une fuite de données est irréversible et sanctionnée par le RGPD.
2. **B** : n'importe qui peut faire planter la route.
3. **C** : la base est bloquée pour tout le monde, mais seulement quand le volume grandit.
4. **E** : il ne crée pas de dégât seul, il amplifie les autres.
5. **A** : cela coûte du temps aux développeurs, sans léser les clients.

**4. La route réécrite**

```javascript
app.get('/v1/users/:id/orders', rateLimit, async (req, res) => {
  const user = await db.users.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ title: 'Utilisateur introuvable', status: 404 });
  }

  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const orders = await db.orders.find({ userId: user.id, after: req.query.cursor, limit });

  res.status(200).json({
    user: { id: user.id, firstName: user.firstName },
    data: orders,
    next_cursor: orders.length === limit ? orders[orders.length - 1].id : null,
  });
});
```
