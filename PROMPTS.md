# Journal de prompts — Groupe : gambergerie (Envel RIGHINI, Dario BEISSMANN, Alban GIRARDI)

IA utilisée : Claude (Claude Code).

## Étapes 0 à 8

**Ce qu'on a demandé à l'IA :**
> fais la partie 2 maintenant

(L'IA avait accès à la page du sujet et aux slides du cours. Aucun contrat ni aucune décision ne lui a été fourni : elle a choisi elle-même le langage, la base, les routes, les limites et les codes d'erreur. Ces choix sont listés dans `DECISIONS.md`.)

**Ce qu'elle a bien fait :**

À compléter par le groupe après relecture. Ce qu'elle a produit :

- le contrat `openapi.yaml`, écrit avant le code ;
- l'API (`src/`), les données de test (`src/seed.js`) et 7 tests (`test/api.test.js`) ;
- les preuves du dossier `preuves/`, obtenues en lançant réellement l'API ;
- `DECISIONS.md` et `README.md`.

**Ce qu'on a dû corriger, et pourquoi :**

À compléter par le groupe.

## Vérification et étape 9 (bonus)

**Ce qu'on a demandé à l'IA :**
> vérifie que les 9 étapes sont couvertes et relance les tests

puis, après son compte rendu (étapes 0 à 8 couvertes, étape 9 absente) :
> Oui, complète

(Aucune décision ne lui a été fournie pour l'étape 9 : elle a choisi la route, le verbe, la limite de 10 envois par 10 secondes et le fait de ne garder que la dernière position. Ces choix sont listés dans `DECISIONS.md`.)

**Ce qu'elle a bien fait :**

À compléter par le groupe après relecture. Ce qu'elle a produit :

- la route `PUT /v1/couriers/{courierId}/position` et son compteur par livreur ;
- un 8e test et la preuve `preuves/etape9-livreur.txt`, obtenue en lançant réellement l'API ;
- la mise à jour du contrat (1.2.0), de `DECISIONS.md` et du `README.md`.

**Ce qu'on a dû corriger, et pourquoi :**

À compléter par le groupe.
