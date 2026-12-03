# Le panthéon — Hall of Fame (Rôle F, défi Data Detective / BGH)

Objet du hall : le tableau d'affichage **Hall of Fame**. Le panneau classe les pièces
du musée à partir des votes des visiteurs et permet de **contrôler** ce classement.

## Ce que fait le contrôle

1. **Classement** : une ligne par pièce, votes comptés, bouton « Voter » (`castVote`).
2. **Votes sources + règle** : tableau `voteId / pièce / visiteur / heure` et règle affichée :
   *un vote par visiteur et par pièce*. Deux votes de même `peerId` et même `exhibitId`
   forment un doublon ; le plus ancien est gardé (à heure égale : plus petit `voteId`,
   ordre par points de code, comme le moteur Data Detective).
3. **Rejouer un doublon** : copie un vote existant sous un nouveau `voteId`, puis envoie un
   **instantané figé** du classement (`items` + `records`) au microservice. Le panneau affiche
   la preuve : badge « Données sources préservées », vote fautif (`recordId` → `duplicateOf`),
   écart chiffré (`4 votes → 3 votes`, `−1`, `−25 %` par rapport au résultat initial),
   `proofHash` (copiable) et les classements **Avant (initial avec doublon)** / **Après (corrigé)**.
   Si les votes contiennent déjà des doublons (double clic sur « Voter »), le bouton
   **« Contrôler les doublons détectés »** lance le même contrôle sans rien injecter.
4. **Décision avec motif** : un seul champ « Raison » pour deux boutons.
   - **Accepter la correction** : motif facultatif ; vide, le motif par défaut est
     « Correction acceptée : doublon de vote exclu selon la règle un vote par visiteur et par pièce. »
     Le classement applique alors la version corrigée.
   - **Laisser signalé** : motif obligatoire (5 à 1000 caractères). Le doublon reste compté
     et le motif reste visible.
   La décision est enregistrée sur le microservice (`Idempotency-Key` déterministe : un double
   clic n'enregistre qu'une décision, `accepter → signaler → accepter` en enregistre trois).
5. **Dernière vérification enregistrée** : à l'ouverture, le panneau relit la dernière revue
   (`GET /api/v1/cases/case-hof-ranking/reviews/latest`). Même après un rechargement (les votes
   P2P repartent de zéro), on retrouve la décision, son motif, l'auteur, l'horodatage, l'écart,
   les deux classements, les votes de l'instantané et le `proofHash`. Si les votes en direct ne
   correspondent plus à l'instantané, le panneau l'indique : la décision archivée porte sur une
   version antérieure du classement.

## P2P et instantané de contrôle

Les votes circulent **de navigateur à navigateur** (trystero, via `useMuseum()` ; tant que la
couche P2P n'est pas branchée, ce sont des votes locaux de même forme) ; notre Worker Cloudflare
ne les relaie jamais. Le contrôle ne change rien à ce principe : au moment du clic, le navigateur
envoie lui-même une **copie figée** des votes au microservice Data Detective (CORS, `fetch` natif,
délai 4 s). Le microservice ne reçoit donc que l'instantané contrôlé, jamais le flux de votes,
et ne modifie pas les données sources (`sourceDataPreserved`). Le `proofHash` est recalculé
à chaque relecture : un instantané altéré serait refusé.

Limites : la confiance repose sur le `peerId` annoncé par chaque pair (pas d'identité forte) ;
seules les revues et décisions sont persistées, pas les votes eux-mêmes.

## Configuration

`VITE_DETECTIVE_URL` (voir `web/.env.example`), lue au build par Vite :

```sh
# web/.env.local
VITE_DETECTIVE_URL=http://127.0.0.1:4000
```

Indicateur en haut du panneau :

| État | Texte affiché |
|---|---|
| Variable vide ou absente | `Mode local` : contrôle calculé dans le navigateur (`ranking.ts`), rien n'est appelé |
| Service joignable | `Microservice Data Detective : connecté` |
| Réseau coupé / délai dépassé | `Mode local hors ligne : décision non persistée` (repli sur le calcul local) |

Le microservice se lance depuis le dépôt Data Detective : `npm run start:service`
(port 4000 par défaut, `CORS_ORIGIN` pour restreindre l'origine autorisée).

## Parcours jury (2 minutes)

1. Ouvrir le hall, cliquer le tableau **Hall of Fame** (ou « Le panthéon » dans le menu Défis).
2. Vérifier l'indicateur `Microservice Data Detective : connecté`.
3. Voter pour deux ou trois pièces, puis lire **Comment c'est compté** (votes sources + règle).
4. Cliquer **Rejouer un doublon** : lire le vote fautif, l'écart chiffré, le `proofHash`
   et comparer **Avant** / **Après**.
5. Écrire un motif et cliquer **Laisser signalé** (ou laisser vide et **Accepter la correction**).
6. Recharger la page (F5) et rouvrir le panneau : la section **Dernière vérification enregistrée**
   montre la même décision, le même motif et le même `proofHash`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `Panel.tsx` | Panneau (seul export : le composant par défaut) |
| `ranking.ts` | Calcul local : déduplication, classement, contrôle hors ligne |
| `api.ts` | Client du microservice (`createRankingReview`, `fetchLatestRankingReview`, `submitReviewDecision`) |
| `*.test.ts(x)` | Tests Vitest (mode local, connecté simulé, hors ligne, rechargement, double clic) |
