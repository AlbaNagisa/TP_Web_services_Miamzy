# Journal de prompts — Groupe gambergerie

Envel RIGHINI, Dario BEISSMANN et Alban GIRARDI

### Étape 0 — Écrire le contrat

> Imagine que l'équipe mobile intègre Miamzy demain. Prépare un contrat OpenAPI qui lui permet de lister et consulter les commandes, d'en créer et d'en payer une, puis de consulter un profil. Donne un exemple de succès et les erreurs prévues pour chaque opération. Fixe les conventions communes `/v1`, centimes d'euro et dates ISO 8601 en UTC. Arrête-toi au contrat pour que le groupe puisse le valider et l'enregistrer dans Git avant le code.

### Étape 1 — Faire tourner les cinq parcours

> Implémente le contrat avec Express et SQLite, puis prépare une base de démonstration reproductible avec au moins 20 restaurants et 5 000 commandes. Fais un parcours de bout en bout avec curl. Crée une commande, suis son en-tête `Location`, paie-la et contrôle aussi la liste et le profil. Pour la création, vérifie le `201` et le calcul du prix à partir de la carte du restaurant.

### Étape 2 — Rendre les erreurs exploitables

> Place-toi du côté de l'application mobile. Pour une commande inconnue, un panier vide et un JSON invalide, donne un statut HTTP adapté et un message qui indique quoi corriger. Passe par une fonction commune et vérifie que les trois réponses ont les mêmes champs et le type `application/problem+json`. Ajoute un essai où le JSON dépasse la taille maximale et attends un `413`.

### Étape 3 — Paginer au niveau de SQLite

> Fais défiler les commandes deux pages de suite en utilisant le curseur renvoyé par l'API. Vérifie que la page par défaut contient 20 lignes, que la suivante reprend au bon identifiant et que `limit=100000` renvoie au maximum 100 commandes. Montre la requête SQL et explique à quoi sert la ligne lue en plus pour calculer le prochain curseur.

### Étape 4 — Rejouer un paiement après une coupure

> Simule une connexion coupée juste après le paiement. Envoie la même requête trois fois au total avec le même `Idempotency-Key`. Compare les statuts et les corps, puis interroge SQLite pour prouver qu'un seul paiement a été enregistré. Essaie ensuite une nouvelle clé sur une autre commande et un appel sans clé. Explique comment la transaction et les 24 heures de conservation permettent de rejouer la réponse.

### Étape 5 — Vérifier les données du profil

> Compare les colonnes du jeu de données utilisateur avec les réponses de l'API. Le profil public doit exposer uniquement l'identifiant et le prénom, et la commande doit contenir seulement la référence de l'utilisateur. Ajoute une assertion qui échoue si l'e-mail, le téléphone ou le hash du mot de passe apparaît dans l'une de ces réponses.

### Étape 6 — Mesurer la limite de requêtes

> Démarre Miamzy avec le quota par défaut et écris une boucle locale de 200 appels avec la même clé. Compte les réponses `200` et `429`, lis `Retry-After` et appelle la même route avec une seconde clé pendant le blocage. Indique où le refus intervient avant SQLite et comment le quota pourrait être partagé entre trois instances.

### Étape 7 — Introduire les codes promo

> Repars de la requête de création utilisée par un client actuel. Envoie le même panier avec et sans `BIENVENUE10`, puis vérifie le total et l'arrondi de la remise en centimes. Garde les champs existants et rends le code promo facultatif. Mets à jour le contrat avec un exemple de panier remisé et la réponse pour un code inconnu.

### Étape 8 — Prouver que les tests détectent une régression

> Prépare une suite d'au moins six tests lançables avec `npm test`. Vérifie notamment le nombre de paiements enregistrés, le nombre maximal de commandes, les champs autorisés du profil et le statut d'une commande inconnue. Lance la suite, puis enlève le plafond de pagination dans une copie temporaire et conserve la sortie du test qui échoue. Vérifie que le README permet de reproduire le lancement de l'API et des tests.

### Étape 9 — Tester le suivi des livreurs

> Fais envoyer deux positions successives au même livreur par `PUT`, puis vérifie que le client retrouve les dernières coordonnées par `GET`. Simule ensuite 50 envois en une seconde pour ce livreur et place un envoi d'un autre livreur au milieu de la rafale. Montre les `429` du premier livreur et la réussite du second. Vérifie que le quota par livreur s'applique aux envois.

## Bilan de l'utilisation de l'IA

Claude Code a reçu une demande globale pour la partie 2, puis deux demandes de suivi pour relancer les tests et compléter le bonus. Il a produit le contrat, l'API, les tests et les premières preuves. Le suivi a ajouté l'envoi de la position et un test dédié.

Lors de la relecture, Codex a relancé les huit tests et reproduit l'échec du test de pagination après retrait du plafond dans une copie temporaire. Deux écarts restent à traiter dans le bonus. La lecture de la position manque et la preuve lance le second livreur après la fin de la rafale.
