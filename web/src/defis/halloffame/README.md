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

### Synchronisation des votes signés (`openVotes`)

Les votes circulent **de navigateur à navigateur** ; notre Worker Cloudflare ne les relaie jamais.
`useMuseum()` (`web/src/shared/museum.tsx`) ouvre la salle de votes avec `openVotes({ identity })`
(`web/src/p2p/votes.ts`) dès que le navigateur le permet (`isP2PSupported()` : HTTPS, IndexedDB,
WebRTC, Web Crypto) :

- **Salle** : Yjs `hof-votes`, `appId` Trystero `ndi2026-musee-2046`, persistée dans IndexedDB
  `musee-2046-room-v1-hof-votes`. Découverte par 4 relais Nostr publics, données en WebRTC direct.
- **Vote signé** : `castVote(exhibitId)` crée `{ voteId, roomId, exhibitId, authorKey, at, signature }`.
  La signature (Ed25519, ou ECDSA P-256 en repli) couvre
  `["musee-2046-vote-v1", voteId, roomId, exhibitId, at]` avec la clé non extractible du navigateur.
- **Contrôle à la réception** : schéma strict (champ inconnu = rejet), pièce connue, horodatage ≤ 24 h
  dans le futur, signature vérifiée. Les rejets sont comptés (`rejectedRecords`).
- **Immuable** : un vote vérifié effacé ou écrasé par un pair est réécrit par les autres répliques.
- **Doublons gardés exprès** : deux votes de la même clé sur la même pièce restent dans la salle. Les
  dédupliquer est le travail de Data Detective (`rank_dedupe_votes`), et l'écart est la démonstration.
- **Limites** : 20 votes par minute et par appareil ; salle plafonnée sous 1 Mio.
- **Sans P2P** (tests, HTTP, navigateur ancien, quota ou fermeture) : le vote reste local, avec
  `peerId: "local"`, et compte quand même sur cet appareil.

`useMuseum()` remplace chaque `authorKey` par son SHA-256 (`hashParticipant`), la même valeur que la
présence. Le panneau ne voit donc jamais de clé publique.

### Pseudonymisation par instantané avant `POST /api/v1/reviews`

Au clic sur **Rejouer un doublon** ou **Contrôler les doublons détectés**, le panneau fige les votes,
les trie dans l'ordre du moteur (`at`, puis `voteId` par points de code) et remplace chaque visiteur par
`p1`, `p2`, … dans l'ordre de son premier vote (`pseudonymize` dans `Panel.tsx`). Seuls
`voteId`, `exhibitId`, `peerId` (`p1`…), `at` sont envoyés, avec `items` (`{ id, title }`) et
`config: { unit: "votes" }` :

```json
{
  "caseId": "case-hof-ranking",
  "ruleType": "rank_dedupe_votes",
  "items": [{ "id": "vaccins-arnm-covid-19", "title": "Les vaccins à ARNm contre la Covid-19" }],
  "records": [
    { "voteId": "v1", "exhibitId": "vaccins-arnm-covid-19", "peerId": "p1", "at": 1796356800000 },
    { "voteId": "v4", "exhibitId": "vaccins-arnm-covid-19", "peerId": "p1", "at": 1796356803000 }
  ],
  "config": { "unit": "votes" }
}
```

- Un `p1` ne vaut que pour **cet** instantané : ni le SHA-256, ni la clé publique, ni l'identifiant WebRTC
  ne quittent le navigateur.
- Les mêmes votes donnent toujours les mêmes pseudonymes, donc le même `proofHash` et le même `reviewId`
  (`rev_` + 32 hex) : renvoyer un instantané identique répond `200` + `Idempotent-Replayed: true`.
- La librairie offre la même transformation, directement sur les votes signés :
  `pseudonymizeVotes(votes)` et `toRankingSnapshot(view, items)` (`web/src/p2p/votes.ts`), qui
  construisent le corps complet ci-dessus.

Le microservice ne reçoit donc que l'instantané contrôlé, jamais le flux de votes, par un `fetch` du
navigateur (CORS, délai 4 s). Il ne modifie pas les données sources (`sourceDataPreserved`) et
recalcule le `proofHash` à chaque relecture : un instantané altéré serait refusé.

Limites : une clé = un navigateur, pas une personne (effacer le stockage crée un nouveau votant) ;
`at` est déclaré par chaque pair ; seules les revues et décisions sont persistées par le service, les
votes eux-mêmes restent dans l'IndexedDB des visiteurs.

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

Le microservice est dans ce dépôt : `cd services/data-detective && npm start`
(Node ≥ 22.5, port 4000 par défaut, `CORS_ORIGIN` pour restreindre l'origine autorisée). Voir
[`services/data-detective/README.md`](../../../../services/data-detective/README.md) et le catalogue des routes dans
[`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../../../documentation/MICROSERVICES_AND_ENDPOINTS.md).

Le P2P des votes ne demande aucune configuration : il démarre seul sur HTTPS (ou `localhost`).
Relais par défaut : `wss://relay.primal.net`, `wss://nostr.data.haus`, `wss://relay.momostr.pink`,
`wss://nostr.bitcoiner.social` (signalisation seulement).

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
