# Musée 2046 — microservices, endpoints et librairie P2P

Ce document décrit **tout ce qui sort du navigateur** dans Musée 2046 : à qui, quand, et pourquoi.
Il couvre trois briques bien séparées :

1. la **couche P2P** (`web/src/p2p`) : présence, votes signés et mur des souvenirs, de navigateur à navigateur ;
2. le **back-end minimal** (`server/`) : un Worker Cloudflare qui sert le site, les exposés et les salles allumées ;
3. le **microservice autonome Data Detective** (`services/data-detective`) : preuve, rejeu et décisions,
   appelé **uniquement sur clic explicite**, avec des instantanés pseudonymisés.

Toutes les valeurs (routes, codes, en-têtes, identifiants, relais) sont relevées dans le code.
Les exemples JSON de la section 3 sont des réponses réelles du service (Node 22.22, stockage SQLite).

Voir aussi : [`README.md`](../README.md) · [`services/data-detective/README.md`](../services/data-detective/README.md) ·
[`web/src/p2p/README.md`](../web/src/p2p/README.md) · [`web/src/defis/visitors/README.md`](../web/src/defis/visitors/README.md) ·
[`web/src/defis/halloffame/README.md`](../web/src/defis/halloffame/README.md)

---

## 1. Architecture globale

```mermaid
flowchart LR
  subgraph NAV["Navigateur du visiteur (React + Vite)"]
    UI["Hall, salles, défis<br/>useMuseum()"]
    P2P["web/src/p2p<br/>Yjs + Trystero<br/>Web Crypto (Ed25519 / P-256)"]
    IDB[("IndexedDB<br/>musee-2046-identity<br/>musee-2046-room-v1-&lt;roomId&gt;")]
    LS[("localStorage<br/>musee-2046-soul-review<br/>musee-2046-soul-decision")]
    UI --> P2P
    P2P --- IDB
    P2P --- LS
  end

  subgraph PAIRS["Autres navigateurs"]
    PEER["Pairs du musée"]
  end

  subgraph NOSTR["Relais Nostr publics (signalisation seulement)"]
    R["wss://relay.primal.net<br/>wss://nostr.data.haus<br/>wss://relay.momostr.pink<br/>wss://nostr.bitcoiner.social"]
  end

  subgraph CF["Cloudflare Workers Free — server/"]
    W["Worker musee-2046<br/>/api/exhibits · /api/state<br/>/api/rooms/:id/light<br/>/api/guard · /api/docagent/*<br/>texte pour curl"]
    KV[("KV MUSEUM_KV")]
    AS[("ASSETS = web/dist<br/>data/exhibits.json")]
    GROQ["API Groq (IA)"]
    W --- KV
    W --- AS
    W --> GROQ
  end

  subgraph DD["Microservice Data Detective — Node ≥ 22.5"]
    S["/api/v1/* (node:http)"]
    DB[("SQLite WAL (node:sqlite)<br/>ou JSON atomique")]
    S --- DB
  end

  P2P <-->|"WebRTC DataChannel<br/>mises à jour Yjs, présence, votes signés"| PEER
  P2P -.->|"découverte des pairs uniquement"| R
  PEER -.-> R
  UI -->|"fetch /api/* (même origine)"| W
  UI ==>|"clic explicite uniquement<br/>instantané pseudonymisé (CORS)"| S
```

Ce qu'il faut retenir :

| Flux | Transport | Contenu | Serveur qui voit le contenu |
|---|---|---|---|
| Présence, votes, mur des souvenirs | WebRTC DataChannel (Trystero) | Mises à jour Yjs, annonces signées | **Aucun** |
| Découverte des pairs | WebSocket vers 4 relais Nostr publics | Offres et réponses de signalisation WebRTC | Les relais, pour la signalisation seulement |
| Musée (exposés, salles allumées), gardien, DocAgent, curl | HTTPS vers le Worker Cloudflare | `exhibits.json`, `litRooms`, prompts IA | Notre Worker (et Groq pour l'IA) |
| Contrôle Data Detective | HTTPS + CORS vers le microservice | Instantané figé et pseudonymisé (`p1`, `p2`, …) | Le microservice Data Detective |

Le Worker **ne relaie jamais** un échange P2P. Le microservice Data Detective **ne reçoit jamais**
le flux de votes ou de présence : il reçoit seulement une copie figée, au moment où un visiteur
clique sur « Vérifier » ou « Rejouer un doublon ».

---

## 2. Back-end minimal : le Worker Cloudflare (`server/`)

Configuration (`server/wrangler.jsonc`) : Worker `musee-2046`, point d'entrée `src/index.ts`,
`compatibility_date` `2026-12-03`, assets `../web/dist` (binding `ASSETS`, `run_worker_first: true`,
`not_found_handling: "single-page-application"`), KV `MUSEUM_KV`, variable `GROQ_MODEL = "openai/gpt-oss-120b"`.
Secret `GROQ_API_KEY` posé avec `npx wrangler secret put GROQ_API_KEY` (en local : `server/.dev.vars`, jamais commité).

URL publique : `https://musee-2046.quitaquota.workers.dev`

| Méthode | Route | Rôle | Réponse |
|---|---|---|---|
| `GET` | `/api/health` | Sonde | `{ "ok": true }` |
| `GET` | `/api/exhibits` | Lire le musée (`exhibits.json` + ajouts DocAgent en KV) | `{ rooms, exhibits }` |
| `POST` | `/api/exhibits` | Ajouter un exposé (DocAgent) | `Exhibit` ; `422 { errors }` si invalide |
| `GET` | `/api/state` | Salles allumées partagées avec curl | `{ litRooms }` |
| `POST` | `/api/rooms/:id/light` | Allumer une salle (web **et** curl) | `{ litRooms }` ; `404` si salle inconnue |
| `POST` | `/api/guard` | Le gardien (To IA or not to BE) | `{ reply, done, verdict? }` |
| `*` | `/api/docagent/*` | Agents du bureau du conservateur (DocAgent) | défini par le rôle E |
| `*` | `/api/*` autre | — | `404 { error }` |
| `GET` | toute autre page, client curl | Version texte (curl-moi ça), `text/plain; charset=utf-8` | ≤ 80 colonnes |
| `GET` | toute autre page, navigateur | Site React (Workers Static Assets) | HTML |

Il n'existe **aucune** route `/api/votes`, `/api/peers`, `/api/wall` ni WebSocket dans le Worker.

### Pourquoi chaque route du Worker existe

| Route | Pourquoi elle est côté serveur | Pourquoi pas en P2P |
|---|---|---|
| `GET /api/exhibits` | Une seule source de vérité, lisible par curl sans JavaScript | Le contenu du musée doit exister même quand personne n'est connecté |
| `POST /api/exhibits` | Un ajout validé par DocAgent doit être vu par tous, y compris curl | Le P2P ne garantit ni présence ni persistance partagée |
| `GET /api/state`, `POST /api/rooms/:id/light` | Défi curl-moi ça : un `curl -X POST` doit changer l'état visible sur le web | curl ne parle pas WebRTC |
| `POST /api/guard`, `/api/docagent/*` | La clé Groq doit rester secrète | Une clé dans le navigateur serait publique |
| Assets + texte curl | Servir le site et la version texte | — |

---

## 3. Microservice Data Detective (`services/data-detective`)

Service HTTP autonome en `node:http`, **zéro dépendance npm**, Node ≥ 22.5.0 (pour `node:sqlite`).
Moteur pur et déterministe dans `engine/`, serveur dans `service/`. Contrat OpenAPI 3.1 servi sur
`GET /api/v1/openapi.json` (titre « Data Detective — microservice BGH », version `1.0.0`).
Démarrage, variables d'environnement et tests : [`services/data-detective/README.md`](../services/data-detective/README.md).

### 3.1 Catalogue des endpoints

Le service expose **13 chemins** et **14 couples méthode + chemin**. `OPTIONS` (pré-vol CORS) répond `204` sur toute route.

| # | Méthode | Chemin | Rôle | Succès | Erreurs propres |
|---|---|---|---|---|---|
| 1 | `GET` | `/api/v1/health` | État, versions, pilote de stockage, jeu de données | `200` | — |
| 2 | `GET` | `/api/v1/openapi.json` | Contrat OpenAPI 3.1 | `200` | — |
| 3 | `GET` | `/api/v1/cases` | Cas de l'adaptateur avec résumé (valeurs, écart, statut, `proofHash`) | `200` | — |
| 4 | `GET` | `/api/v1/cases/:caseId/proof` | Preuve complète d'un cas | `200` | `404 CASE_NOT_FOUND` |
| 5 | `POST` | `/api/v1/cases/:caseId/replay` | Rejoue l'anomalie sur une copie (corps vide ou `{}`) | `200` | `404`, `422` |
| 6 | `POST` | `/api/v1/cases/:caseId/decisions` | Enregistre `accepted` / `flagged` + motif | `201` (`200` si rejouée) | `404`, `409`, `422` |
| 7 | `GET` | `/api/v1/cases/:caseId/decisions` | Journal des décisions d'un cas | `200` | `404 CASE_NOT_FOUND` |
| 8 | `GET` | `/api/v1/decisions` | Toutes les décisions, filtres `?caseId=` et `?reviewId=` | `200` | — |
| 9 | `GET` | `/api/v1/decisions/:decisionId` | Une décision (cible des en-têtes `Location`) | `200` | `404 DECISION_NOT_FOUND` |
| 10 | `POST` | `/api/v1/replay/custom` | Rejeu sans persistance d'un jeu fourni (les 4 règles) | `200` | `422` |
| 11 | `POST` | `/api/v1/reviews` | Persiste un **instantané** et sa preuve (les 4 règles) | `201` (`200` si déjà connu) | `422`, `501` |
| 12 | `GET` | `/api/v1/reviews/:reviewId` | Relit une revue et **revérifie** son `proofHash` | `200` | `404 REVIEW_NOT_FOUND`, `500`, `501` |
| 13 | `POST` | `/api/v1/reviews/:reviewId/decisions` | Décision rattachée à une revue | `201` (`200` si rejouée) | `404`, `409`, `422`, `501` |
| 14 | `GET` | `/api/v1/cases/:caseId/reviews/latest` | Dernière revue d'un dossier (survit au rechargement) | `200` | `404 REVIEW_NOT_FOUND`, `501` |

Les « 13 endpoints » souvent cités correspondent aux lignes 1 à 8 et 10 à 14 ; la ligne 9
(`GET /api/v1/decisions/:decisionId`) est la ressource pointée par `Location`.

### 3.2 Codes HTTP et format d'erreur

Toute erreur a la forme `{ "error": { "code", "message", "details"? } }`, messages en français.

| Code | `error.code` | Quand |
|---|---|---|
| `200` | — | Lecture, rejeu, ou écriture **rejouée** (avec `Idempotent-Replayed: true`) |
| `201` | — | Décision ou revue créée (avec `Location`) |
| `204` | — | Pré-vol `OPTIONS` (`Access-Control-Max-Age: 600`) |
| `400` | `INVALID_JSON` | Corps illisible |
| `404` | `ROUTE_NOT_FOUND`, `CASE_NOT_FOUND`, `DECISION_NOT_FOUND`, `REVIEW_NOT_FOUND` | Ressource ou route absente |
| `405` | `METHOD_NOT_ALLOWED` | Méthode non prévue ; en-tête `Allow` (ex. `Allow: POST, OPTIONS`) |
| `409` | `IDEMPOTENCY_CONFLICT` | Même `Idempotency-Key`, contenu de décision différent |
| `413` | `PAYLOAD_TOO_LARGE` | Corps > 64 Kio (rejeu de cas, décisions) ou > 512 Kio (`/replay/custom`, `/reviews`) |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | Corps non JSON (`application/json` ou `application/*+json` attendu) |
| `422` | `VALIDATION_ERROR` | Champ invalide ; `details.field` nomme le champ |
| `500` | `INTERNAL_ERROR` | Données d'adaptateur invalides, ou instantané stocké qui ne reproduit plus son `proofHash` |
| `501` | `NOT_IMPLEMENTED` | Le stockage branché n'implémente pas les revues |
| `503` | `SERVICE_UNAVAILABLE` | Service en cours d'arrêt |

### 3.3 En-têtes

| En-tête | Sens | Valeur |
|---|---|---|
| `Idempotency-Key` (requête) | Clé d'idempotence d'une décision, 1 à 255 caractères ASCII imprimables. Prioritaire sur `idempotencyKey` dans le corps | libre |
| `Idempotent-Replayed` (réponse) | La requête était déjà enregistrée : rien n'a été écrit | `true` |
| `Location` (réponse `201`) | Ressource créée | `/api/v1/decisions/dec_<uuid>` ou `/api/v1/reviews/rev_<32 hex>` |
| `Content-Location` (réponse `200` rejouée) | Ressource existante | idem |
| `X-Request-Id` | Repris de la requête s'il respecte `^[\w.:-]{1,128}$`, sinon UUID généré | — |
| `Access-Control-Allow-Origin` | `*` par défaut ; sinon l'origine de `CORS_ORIGIN` (liste séparée par des virgules, avec `Vary: Origin`) | — |
| `Access-Control-Allow-Methods` | | `GET, POST, OPTIONS` |
| `Access-Control-Allow-Headers` | | `Content-Type, Idempotency-Key` |
| `Access-Control-Expose-Headers` | Lisibles par le navigateur | `Location, Content-Location, Idempotent-Replayed, X-Request-Id` |
| `Cache-Control`, `X-Content-Type-Options` | | `no-store`, `nosniff` |

### 3.4 Les quatre règles du moteur

| `ruleType` | Anomalie | Utilisation dans Musée 2046 | Entrée |
|---|---|---|---|
| `sum_deduplicate` | `duplicate` | **Compteur d'âmes** (`case-soul-counter`) ; cas démo `case-dup-arnm` (3400 → 2550, −25 %) | `{ records, config? }` |
| `avg_exclude_missing` | `missing` | Cas démo `case-missing-geotherm` (210 → 280, +33,33 %) | `{ records, config? }` |
| `sum_filter_range` | `out_of_range` | Revue ou rejeu libre | `{ records, config? }` |
| `rank_dedupe_votes` | `duplicate` | **Hall of Fame** (`case-hof-ranking`) | `{ items, records, config? }` |

- Les trois règles de fiches partagent la configuration par défaut `valueField: "beneficiariesM"`,
  `recordIdField: "recordId"`, `uniqueKeyFields: ["exhibitCode", "year"]`, `galleryField: "gallery"`,
  `minYear: 2006`, `maxYear: 2046`. Le Compteur d'âmes la remplace (voir 3.5).
- `rank_dedupe_votes` : `items` = `{ id, title }[]`, `records` = `{ voteId, exhibitId, peerId, at }[]`,
  `config` = `{ unit }` seulement. Un même `peerId` ne compte qu'une fois par `exhibitId` : le vote le plus
  ancien (`at` croissant, puis `voteId` par points de code) est gardé. Les votes sur une pièce inconnue sont ignorés.
- Tout champ inconnu est refusé (`422`), au plus 10 000 fiches par appel.
- Le calcul se fait sur une copie : la réponse porte toujours `sourceDataPreserved: true`.
- `proofHash` = SHA-256 d'une forme canonique (clés triées) du calcul, sans horodatage ni identifiant de requête,
  avec `engineVersion` `1.0.0`. Une revue a pour identifiant `reviewId = "rev_" + 32 premiers caractères hex du proofHash` :
  le même instantané donne toujours la même revue.

Règles de `POST /api/v1/reviews` :

- `caseId` : 1 à 120 caractères ASCII imprimables, sans `/`, et **différent** d'un cas de l'adaptateur
  (`case-dup-arnm` → `422`).
- Un dossier ne porte qu'une règle : envoyer `avg_exclude_missing` sur `case-soul-counter`, déjà suivi en
  `sum_deduplicate`, renvoie `422` (champ `ruleType`).
- `GET` d'une revue recalcule le `proofHash` à partir de l'instantané stocké ; un écart renvoie `500`.

Règles des décisions (`/cases/:caseId/decisions` et `/reviews/:reviewId/decisions`) :

- `decision` : `accepted` ou `flagged` ; `reason` : 5 à 1000 caractères **obligatoire dans les deux cas** ;
  `actor` : 120 caractères maximum, défaut `Jury BGH`.
- Même `Idempotency-Key` + même contenu → `200` + `Idempotent-Replayed: true` ; contenu différent → `409`.
- Sans clé, une décision identique à la dernière du même périmètre (même cas, même revue, même motif normalisé,
  même auteur, même `proofHash`) est aussi dédupliquée.

### 3.5 Exemple réel : Compteur d'âmes (`case-soul-counter`)

Trois sessions dans le hall, dont deux ouvertes par le même navigateur (`p1`). Corps envoyé par
`verifySouls()` (`web/src/p2p/detective.ts`), à écrire dans un fichier UTF-8 `soul.json` :

```json
{
  "caseId": "case-soul-counter",
  "ruleType": "sum_deduplicate",
  "records": [
    { "recordId": "sess-a", "participantHash": "p1", "value": 1, "gallery": "hall" },
    { "recordId": "sess-b", "participantHash": "p2", "value": 1, "gallery": "hall" },
    { "recordId": "sess-c", "participantHash": "p1", "value": 1, "gallery": "hall" }
  ],
  "config": {
    "valueField": "value",
    "recordIdField": "recordId",
    "uniqueKeyFields": ["participantHash"],
    "galleryField": "gallery",
    "unit": "âmes",
    "entityLabelSingular": "âme",
    "entityLabelPlural": "âmes"
  }
}
```

```sh
curl -s -i -X POST http://127.0.0.1:4000/api/v1/reviews \
  -H 'Content-Type: application/json' --data-binary @soul.json
```

> Sous Windows, envoyez le corps avec `--data-binary @fichier` (fichier UTF-8) plutôt qu'avec `-d '…'` :
> l'encodage de la console change les accents de `âmes`, donc le `proofHash`.

Réponse `201 Created`, `Location: /api/v1/reviews/rev_8155f3b026c4868d92f6fddb7aaf0b74` (extrait) :

```json
{
  "deduplicated": false,
  "review": {
    "reviewId": "rev_8155f3b026c4868d92f6fddb7aaf0b74",
    "caseId": "case-soul-counter",
    "ruleType": "sum_deduplicate",
    "proofHash": "8155f3b026c4868d92f6fddb7aaf0b74e9d9b61c67a1b0d55b12734f9a55bfd7",
    "createdAt": "2026-12-04T03:07:18.142Z"
  },
  "result": {
    "sourceDataPreserved": true,
    "anomaly": {
      "type": "duplicate",
      "severity": "high",
      "summary": "1 doublon exact détecté : sess-c duplique sess-a (participantHash = \"p1\").",
      "faultyRecords": [
        { "recordId": "sess-c", "issue": "duplicate", "duplicateOf": "sess-a", "excludedValue": 1 }
      ]
    },
    "comparison": {
      "initialValue": 3,
      "estimatedCorrectedValue": 2,
      "delta": -1,
      "deltaPercent": -33.33,
      "percentBase": "initial",
      "unit": "âmes",
      "impactExplanation": "Le doublon (sess-c → sess-a) est compté deux fois dans le total initial : le résultat estimé corrigé est 2 âmes au lieu de 3 âmes (écart -1 âmes, -33,33 % par rapport au résultat initial)."
    },
    "reproducibility": {
      "proofHash": "8155f3b026c4868d92f6fddb7aaf0b74e9d9b61c67a1b0d55b12734f9a55bfd7",
      "sourceRevision": "custom-d533f4a176cddb10",
      "engineVersion": "1.0.0"
    }
  },
  "latestDecision": null,
  "decisions": []
}
```

Renvoyer le même fichier donne `200 OK`, `Idempotent-Replayed: true`,
`Content-Location: /api/v1/reviews/rev_8155f3b026c4868d92f6fddb7aaf0b74`.

Décision avec motif (fichier `decision.json`) :

```json
{ "decision": "flagged", "reason": "Doublon rejoué pour la démo, on garde le signalement.", "actor": "Jury BGH" }
```

```sh
curl -s -i -X POST http://127.0.0.1:4000/api/v1/reviews/rev_8155f3b026c4868d92f6fddb7aaf0b74/decisions \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: demo-souls-001' --data-binary @decision.json
```

```http
HTTP/1.1 201 Created
Location: /api/v1/decisions/dec_f5751bda-2f65-4e1b-b48b-6ddcda1ca971
```

```json
{
  "deduplicated": false,
  "decision": {
    "decisionId": "dec_f5751bda-2f65-4e1b-b48b-6ddcda1ca971",
    "caseId": "case-soul-counter",
    "decision": "flagged",
    "reason": "Doublon rejoué pour la démo, on garde le signalement.",
    "actor": "Jury BGH",
    "initialValue": 3,
    "estimatedCorrectedValue": 2,
    "delta": -1,
    "proofHash": "8155f3b026c4868d92f6fddb7aaf0b74e9d9b61c67a1b0d55b12734f9a55bfd7",
    "idempotencyKey": "demo-souls-001",
    "createdAt": "2026-12-04T03:07:32.594Z",
    "reviewId": "rev_8155f3b026c4868d92f6fddb7aaf0b74"
  },
  "review": { "reviewId": "rev_8155f3b026c4868d92f6fddb7aaf0b74", "caseId": "case-soul-counter", "...": "..." },
  "decisions": ["..."]
}
```

Même requête rejouée → `200 OK` + `Idempotent-Replayed: true`. Même clé avec `"decision": "accepted"` → `409` :

```json
{ "error": { "code": "IDEMPOTENCY_CONFLICT", "message": "Cette clé d'idempotence a déjà été utilisée pour ce cas avec un contenu de décision différent.", "details": { "field": "idempotencyKey", "caseId": "case-soul-counter", "idempotencyKey": "demo-souls-001" } } }
```

Relire après un rechargement :

```sh
curl -s http://127.0.0.1:4000/api/v1/cases/case-soul-counter/reviews/latest
# → 200 { review, snapshot, result, latestDecision, decisions }
curl -s http://127.0.0.1:4000/api/v1/cases/case-inconnu/reviews/latest
# → 404 {"error":{"code":"REVIEW_NOT_FOUND","message":"Revue introuvable.","details":{"caseId":"case-inconnu"}}}
```

### 3.6 Exemple réel : Hall of Fame (`case-hof-ranking`)

Deux visiteurs pseudonymisés ; `p1` a voté deux fois pour la même pièce (`v4` rejoue `v1`). Fichier `hof.json` :

```json
{
  "caseId": "case-hof-ranking",
  "ruleType": "rank_dedupe_votes",
  "items": [
    { "id": "vaccins-arnm-covid-19", "title": "Les vaccins à ARNm contre la Covid-19" },
    { "id": "james-webb-lance", "title": "Lancement du télescope spatial James-Webb" }
  ],
  "records": [
    { "voteId": "v1", "exhibitId": "vaccins-arnm-covid-19", "peerId": "p1", "at": 1796356800000 },
    { "voteId": "v2", "exhibitId": "james-webb-lance", "peerId": "p2", "at": 1796356801000 },
    { "voteId": "v3", "exhibitId": "vaccins-arnm-covid-19", "peerId": "p2", "at": 1796356802000 },
    { "voteId": "v4", "exhibitId": "vaccins-arnm-covid-19", "peerId": "p1", "at": 1796356803000 }
  ],
  "config": { "unit": "votes" }
}
```

```sh
curl -s -i -X POST http://127.0.0.1:4000/api/v1/reviews \
  -H 'Content-Type: application/json' --data-binary @hof.json
```

Réponse `201 Created`, `Location: /api/v1/reviews/rev_ee56b79ae80a4575b076a5fdc2fb326f` (extrait) :

```json
{
  "deduplicated": false,
  "review": {
    "reviewId": "rev_ee56b79ae80a4575b076a5fdc2fb326f",
    "caseId": "case-hof-ranking",
    "ruleType": "rank_dedupe_votes",
    "proofHash": "ee56b79ae80a4575b076a5fdc2fb326f021906a3a8f45d06129caf5a99517ed4",
    "createdAt": "2026-12-04T03:07:18.228Z"
  },
  "result": {
    "sourceDataPreserved": true,
    "anomaly": {
      "type": "duplicate",
      "summary": "1 vote en double détecté : v4 duplique v1 (visiteur p1, pièce vaccins-arnm-covid-19).",
      "faultyRecords": [
        {
          "recordId": "v4",
          "issue": "duplicate",
          "duplicateOf": "v1",
          "reason": "Vote répété du visiteur p1 pour « Les vaccins à ARNm contre la Covid-19 » : le premier vote (v1) est conservé, celui-ci est exclu du classement corrigé.",
          "excludedValue": 1
        }
      ]
    },
    "ignoredRecords": [],
    "ranking": {
      "before": [
        { "exhibitId": "vaccins-arnm-covid-19", "title": "Les vaccins à ARNm contre la Covid-19", "count": 3, "rank": 1 },
        { "exhibitId": "james-webb-lance", "title": "Lancement du télescope spatial James-Webb", "count": 1, "rank": 2 }
      ],
      "after": [
        { "exhibitId": "vaccins-arnm-covid-19", "title": "Les vaccins à ARNm contre la Covid-19", "count": 2, "rank": 1 },
        { "exhibitId": "james-webb-lance", "title": "Lancement du télescope spatial James-Webb", "count": 1, "rank": 2 }
      ],
      "changed": true
    },
    "comparison": {
      "initialValue": 4,
      "estimatedCorrectedValue": 3,
      "delta": -1,
      "deltaPercent": -25,
      "percentBase": "initial",
      "unit": "votes"
    },
    "reproducibility": {
      "proofHash": "ee56b79ae80a4575b076a5fdc2fb326f021906a3a8f45d06129caf5a99517ed4",
      "sourceRevision": "votes-ee56b79ae80a4575",
      "engineVersion": "1.0.0"
    }
  },
  "latestDecision": null,
  "decisions": []
}
```

### 3.7 Autres appels utiles

```sh
curl -s http://127.0.0.1:4000/api/v1/health
curl -s http://127.0.0.1:4000/api/v1/cases
# case-dup-arnm         sum_deduplicate     3400 → 2550  (−25 %)     proofHash ae56fc224fff19d3…
# case-missing-geotherm avg_exclude_missing  210 → 280   (+33,33 %)  proofHash 2bad66e052f0d04f…
curl -s http://127.0.0.1:4000/api/v1/cases/case-dup-arnm/proof
curl -s -X POST http://127.0.0.1:4000/api/v1/cases/case-dup-arnm/replay
curl -s "http://127.0.0.1:4000/api/v1/decisions?reviewId=rev_8155f3b026c4868d92f6fddb7aaf0b74"
curl -s -i -X DELETE http://127.0.0.1:4000/api/v1/reviews     # 405, Allow: POST, OPTIONS
curl -s -X POST http://127.0.0.1:4000/api/v1/reviews -H 'Content-Type: text/plain' -d x   # 415
```

---

## 4. Librairie P2P (`web/src/p2p`)

Couche « Débranchez le serveur ! » : présence, votes et mur partagés **sans serveur à nous**.
Détails de sécurité et limites : [`web/src/p2p/README.md`](../web/src/p2p/README.md).

### 4.1 API publique (`web/src/p2p/index.ts`)

| Export | Fichier | Rôle |
|---|---|---|
| `loadOrCreateIdentity(store?)` | `identity.ts` | Clé de l'appareil (Ed25519, repli ECDSA P-256), non extractible, stockée en IndexedDB ; identité éphémère si le stockage est bloqué |
| `indexedDbKeyStore()` | `identity.ts` | Stockage de clé par défaut (`musee-2046-identity`) |
| `openPresence({ identity })` | `presence.ts` | Sessions présentes dans le hall, annonces signées, rien n'est persisté |
| `hashParticipant(publicKey)` | `presence.ts` | SHA-256 hex d'une clé publique : une valeur par profil de navigateur |
| `openWall(roomId, { identity })` | `wall.ts` | Mur des souvenirs + discussion signés (Yjs) ; `addMemory`, `restoreMemory`, `sendChat` |
| `openVotes({ identity, exhibitIds? })` | `votes.ts` | Votes signés du Hall of Fame (salle `hof-votes`), doublons **gardés** volontairement |
| `castVote(exhibitId)` | `votes.ts` (méthode de `Votes`) | Signe et publie un vote (20 votes/min par appareil) |
| `pseudonymizeVotes(votes)` | `votes.ts` | Remplace chaque clé par `p1`, `p2`, … dans l'ordre du premier vote |
| `toRankingSnapshot(viewOrVotes, items)` | `votes.ts` | Corps complet pour `POST /api/v1/reviews` en `rank_dedupe_votes` |
| `canonicalVoteBytes`, `verifyVote`, `parseVoteRecord` | `votes.ts` | Octets signés, vérification, contrôle de schéma |
| `buildSoulSnapshot(sessions)` | `souls.ts` | Fige les sessions en fiches `sess-a` / `p1` sans identifiant réutilisable |
| `checkSouls(records)` | `souls.ts` | Contrôle local « 1 âme = 1 navigateur » |
| `withReplayedDuplicate(sessions)` | `souls.ts` | Démo : copie locale avec une session dupliquée, jamais diffusée |
| `snapshotHash`, `soulDeltaPercent` | `souls.ts` | Empreinte locale d'un instantané, arrondi identique au moteur |
| `verifySouls(records, { serviceUrl })` | `detective.ts` | `POST /api/v1/reviews` sur `case-soul-counter`, repli local si le service est absent |
| `fetchSoulReview(reviewId)` | `detective.ts` | `GET /api/v1/reviews/:reviewId` |
| `fetchLatestSoulReview()` | `detective.ts` | `GET /api/v1/cases/case-soul-counter/reviews/latest` |
| `assertPseudonymous`, `loadLastSoulReviewId`, `saveLastSoulReviewId` | `detective.ts` | Garde-fou de confidentialité, pointeur de dernière revue |
| `submitSoulDecision(verdict, input)` | `decision.ts` | `POST /api/v1/reviews/:reviewId/decisions` avec `Idempotency-Key` déterministe, repli local |
| `loadSoulDecision`, `saveSoulDecision`, `soulDecisionIdempotencyKey` | `decision.ts` | Miroir local et clé `souls-<fnv1a64>-<fnv1a64>` |
| `isP2PSupported()` | `support.ts` | Contexte sécurisé + IndexedDB + `RTCPeerConnection` + `crypto.subtle` |
| `LIMITS` | `validation.ts` | 280 caractères, 64 pour un id, 500 messages, décalage d'horloge toléré 24 h |
| Constantes | — | `SOUL_CASE_ID = "case-soul-counter"`, `SOUL_RULE_TYPE = "sum_deduplicate"`, `SOUL_CONFIG`, `HOF_CASE_ID = "case-hof-ranking"`, `VOTES_ROOM_ID = "hof-votes"` |

### 4.2 Stockage local

| Où | Nom | Contenu |
|---|---|---|
| IndexedDB | `musee-2046-identity` (magasin `keys`, clé `current`) | La `CryptoKey` privée non extractible + la clé publique |
| IndexedDB | `musee-2046-room-v1-<roomId>` (y-indexeddb) | Document Yjs d'une salle, par ex. `musee-2046-room-v1-hof-votes` |
| localStorage | `musee-2046-soul-review` | Dernier `reviewId` du Compteur d'âmes (`rev_` + 32 hex) |
| localStorage | `musee-2046-soul-decision` | Miroir local de la dernière décision (`persisted: "service"` ou `"local"`) |

La présence n'écrit **rien** : une session n'existe que tant que son onglet est connecté.

### 4.3 Canaux Trystero

| Usage | `appId` (espace de noms de signalisation) | Salle | Action |
|---|---|---|---|
| Salles Yjs (votes, mur) | `ndi2026-musee-2046` | `hof-votes` pour les votes ; un mur par salle du musée (`sante`, `espace`, `numerique`, `climat`, `societe`) | `yjs-upd-v2` |
| Présence | `ndi2026-musee-2046-presence` | `hall` | `presence-v1` |

Seuls les pairs qui partagent le même `appId` se rencontrent. Les noms d'action changent avec le format
de message (Trystero limite un nom d'action à 12 octets).

### 4.4 Relais de signalisation

Relais Nostr publics par défaut (`DEFAULT_RELAY_URLS` dans `room.ts`, repris par `presence.ts`) :

- `wss://relay.primal.net`
- `wss://nostr.data.haus`
- `wss://relay.momostr.pink`
- `wss://nostr.bitcoiner.social`

Ils ne servent qu'à la **découverte** des pairs (échange d'offres WebRTC). Les données passent ensuite par
le canal WebRTC direct. On peut les remplacer avec `relayUrls` (1 à 8 URL `wss://`, sans identifiants,
sans `?` ni `#`) et changer les serveurs STUN avec `rtcConfig`.

---

## 5. Comparaison des trois briques

| | Worker Cloudflare (`server/`) | Data Detective (`services/data-detective`) | P2P (`web/src/p2p`) |
|---|---|---|---|
| Rôle | Servir le site, le musée, curl, l'IA | Prouver, rejouer, journaliser les décisions | Présence, votes, mur partagés |
| Exécution | Cloudflare Workers Free (10 ms CPU / requête) | Node ≥ 22.5, processus autonome | Navigateur du visiteur |
| Données | `exhibits.json` (lecture seule), KV `MUSEUM_KV` (ajouts DocAgent, `litRooms`) | SQLite WAL (`node:sqlite`) ou JSON atomique : revues + décisions | IndexedDB (Yjs, clé), localStorage (pointeurs) |
| Voit les votes et la présence ? | **Non**, jamais | Seulement un instantané pseudonymisé, sur clic | Oui (chaque pair) |
| Identité | Aucune | Aucune (`actor` déclaratif) | Clé Ed25519 / P-256 par navigateur |
| Appelé par | Toutes les pages, curl | Panneaux Hall of Fame et Compteur d'âmes, sur clic | `useMuseum()` au chargement, si `isP2PSupported()` |
| Panne | Le site est hors ligne | Repli sur le calcul local, décision gardée sur l'appareil | Le musée marche en local ; stockage en mémoire si IndexedDB bloque |
| Coût | 0 € (Workers Free) | 0 € en local ; tout hôte Node | 0 € (relais publics, STUN par défaut) |

Pourquoi Data Detective n'est pas dans le Worker : il a besoin de `node:sqlite` et d'un système de
fichiers pour persister revues et décisions, ce que Cloudflare Workers n'offre pas. Il reste donc un
service Node séparé, appelé directement par le navigateur (CORS), sans passer par le Worker.
