# Microservices et endpoints — Musée 2046

Ce document décrit **tout ce qui parle à quoi** dans le Musée 2046 : le hall 3D
du système solaire et sa couche pair-à-pair (P2P) entre navigateurs, le Worker
Cloudflare minimal, et le microservice optionnel **Data Detective** (défi BGH).

Tous les exemples `curl` et toutes les réponses ci-dessous ont été **rejoués le
2026-12-04** contre une instance locale de `services/data-detective` (Node
22.22.0, stockage SQLite temporaire, puis arrêtée et nettoyée). Les empreintes
`proofHash` citées sont aussi épinglées dans
[`services/data-detective/service/test/service.test.js`](../services/data-detective/service/test/service.test.js).

Sommaire :

1. [Architecture](#1-architecture)
2. [Couche P2P navigateur](#2-couche-p2p-navigateur)
3. [Worker Cloudflare](#3-worker-cloudflare)
4. [Data Detective : les 14 endpoints](#4-data-detective--les-14-endpoints)
5. [En-têtes CORS, idempotence et erreurs](#5-en-têtes-cors-idempotence-et-erreurs)
6. [Exemples curl vérifiés](#6-exemples-curl-vérifiés)
7. [Empreintes de référence](#7-empreintes-de-référence)
8. [Stockage côté navigateur](#8-stockage-côté-navigateur)

---

## 1. Architecture

Trois blocs indépendants. Aucun d'eux ne relaie les données d'un autre :

- **(a) Navigateur** : le hall 3D, la présence P2P signée et le mur Yjs. Les
  visiteurs se trouvent par des relais Nostr publics (signalisation seulement),
  puis échangent directement en WebRTC. **Aucun serveur du musée ne relaie la
  présence ni le mur.**
- **(b) Worker Cloudflare** (`server/`) : sert le site, le catalogue
  `exhibits.json` (KV), l'état `litRooms` et les deux défis IA (Groq).
- **(c) Data Detective** (`services/data-detective/`) : microservice Node
  autonome, **optionnel**. Le navigateur ne l'appelle que sur **clic explicite**
  du visiteur, avec un instantané de 4 champs par planète.

```mermaid
flowchart LR
  subgraph A["(a) Navigateur : hall 3D + P2P (zéro relais backend)"]
    SS["Hall 3D<br/>SolarSystem.tsx"]
    SP["Store solarPresence<br/>notifications .glass arrivée/départ"]
    PR["openPresence<br/>annonce signée (planetName)"]
    WL["openWall<br/>Yjs CRDT + IndexedDB"]
    PD["planetDetective<br/>buildPlanetSnapshot → verifyPlanetDuplicates"]
    LS[("IndexedDB · sessionStorage · localStorage")]
    PR --> SP --> SS
    WL --> LS
    PR --> LS
    PD --> LS
  end

  NOSTR[["4 relais Nostr publics<br/>signalisation WebRTC uniquement"]]
  PEERS(("Autres navigateurs<br/>WebRTC DataChannel"))

  subgraph B["(b) Worker Cloudflare minimal (server/)"]
    W["/api/health · /api/exhibits<br/>/api/state (litRooms) · /api/rooms/:id/light<br/>/api/guard · /api/docagent/*"]
    KV[("KV MUSEUM_KV<br/>seed exhibits.json")]
    GROQ[["API Groq (IA)"]]
    W --> KV
    W --> GROQ
  end

  subgraph C["(c) Data Detective optionnel (services/data-detective/)"]
    DD["node:http · 14 routes /api/v1/*"]
    DB[("SQLite WAL<br/>ou JSON")]
    DD --> DB
  end

  PR <-. "découverte" .-> NOSTR
  WL <-. "découverte" .-> NOSTR
  PR <== "annonces signées" ==> PEERS
  WL <== "mises à jour Yjs" ==> PEERS
  SS -- "fetch /api/*" --> W
  PD -- "clic explicite : POST /api/v1/reviews<br/>4 champs par fiche (CORS direct)" --> DD
```

Points clés :

- Le Worker **ne voit jamais** la présence, le mur ni les noms de planètes.
- Data Detective ne reçoit que `recordId`, `planetName`, `value`, `gallery` —
  jamais l'identifiant de transport WebRTC, la clé publique ni la signature
  (voir [`web/src/p2p/README.md`](../web/src/p2p/README.md#confidentialité--liste-blanche-de-4-champs)).
- Sans Data Detective (URL vide ou service injoignable), la vérification tourne
  **localement** dans le navigateur avec le même algorithme.

> **État d'intégration (2026-12-04, rédaction).** La bibliothèque
> `web/src/p2p/` est complète et testée (163 tests Vitest).
> `web/src/shared/museum.tsx` ouvre la présence (chargement paresseux, jamais
> en test, seulement si `isP2PSupported()`) et alimente le store
> `web/src/shared/solarPresence.ts`, que `SolarSystem.tsx` lit pour afficher un
> système démarrant avec le Soleil seul puis faire apparaître une planète 3D par
> visiteur connecté (celle du visiteur mise en avant par `★ VOUS`) avant de la
> retirer à son départ. Les composants `web/src/hall/SolarHud.tsx` (sur `/`),
> `SolarNotifications.tsx` (cartes `.glass` d'arrivée et de départ) et `PlanetDetectivePanel.tsx` (lit
> `VITE_DETECTIVE_URL`) sont montés par `web/src/App.tsx`. Le mur
> (`openWall`) est ouvert par `web/src/defis/visitors/Panel.tsx`.

---

## 2. Couche P2P navigateur

Référence complète : [`web/src/p2p/README.md`](../web/src/p2p/README.md).
Point d'entrée unique : `web/src/p2p/index.ts`.

| Élément | Valeur réelle (code) |
| --- | --- |
| Transport | Trystero `^0.21.8` (stratégie Nostr) + WebRTC |
| `appId` du mur | `ndi2026-musee-2046` (`APP_ID`, `room.ts`) |
| `appId` de la présence | `ndi2026-musee-2046-presence` |
| Salle de présence | `hall` |
| Action de présence | `presence-v1` |
| Action Yjs du mur | `yjs-upd-v2` |
| Identifiant de salle du mur | `roomId` : 1 à 64 caractères `[a-zA-Z0-9_-]` |
| Relais Nostr par défaut | `wss://relay.primal.net`, `wss://nostr.data.haus`, `wss://relay.momostr.pink`, `wss://nostr.bitcoiner.social` |
| Signatures | Ed25519 (WebCrypto), repli ECDSA P-256 |
| Message signé de présence | `["musee-2046-presence-v1", appId, sessionId, publicKey, joinedAt, planetName]` |

### API publique (`web/src/p2p/index.ts`)

| Fonction | Rôle |
| --- | --- |
| `openPresence({ identity, planetName?, relayUrls?, appId?, rtcConfig?, now? })` | Rejoint la salle `hall`, annonce `{ publicKey, joinedAt, planetName, signature }` signée, vérifie celles des pairs. Renvoie `{ getView, subscribe, close }`. N'attend jamais de pair. |
| `PLANET_CATALOG` | 16 mondes visiteurs : Europa, Titan, Enceladus, Ganymède, Callisto, Io, Triton, Charon, Cérès, Éris, Sedna, Phobos, Kepler-442b, Proxima b, TRAPPIST-1e, Gliese 667Cc. |
| `resolveVisitorPlanetName(search?, store?)` | `?planet=` valide d'abord, puis la planète gardée pour l'onglet, sinon un tirage du catalogue. Écrit `musee-2046-planet-name` en `sessionStorage`. |
| `toPlanetSessions(sessions)` | Garde les sessions de présence qui ont annoncé une planète. |
| `buildPlanetSnapshot(sessions)` | Fige les sessions en fiches `{ recordId: "planete-a", planetName, value: 1, gallery: "solar-system" }`, triées par `joinedAt` puis `sessionId`. |
| `checkPlanetDuplicates(records)` | Vérification locale : garde la première fiche par `planetName`, signale les suivantes. |
| `withReplayedPlanetDuplicate(sessions)` | Démo : ajoute une copie **locale** (`simulated: true`, jamais diffusée) de la planète de l'onglet. |
| `verifyPlanetDuplicates(records, { serviceUrl?, timeoutMs?, fetcher?, store? })` | `POST /api/v1/reviews` (`case-planet-duplicates`), sinon repli local. Mémorise `musee-2046-planet-review`. |
| `submitPlanetDecision(verdict, { choice, reason?, author?, baseDecisionId? }, options)` | `POST /api/v1/reviews/:reviewId/decisions` avec un `Idempotency-Key` déterministe ; miroir local `musee-2046-planet-decision`. |
| `fetchPlanetReview(reviewId, options)` | `GET /api/v1/reviews/:reviewId`. |
| `fetchLatestPlanetReview(options)` | `GET /api/v1/cases/case-planet-duplicates/reviews/latest`. |
| `openWall(roomId, { identity, ... })` | Mur des souvenirs et chat : Yjs CRDT, persistance IndexedDB, enregistrements signés, réparation locale. |

---

## 3. Worker Cloudflare

Code : [`server/src/index.ts`](../server/src/index.ts), configuration
[`server/wrangler.jsonc`](../server/wrangler.jsonc) (Workers Free, assets
`../web/dist`, KV `MUSEUM_KV`, variable `GROQ_MODEL`, secret `GROQ_API_KEY`).

| Méthode | Chemin | Rôle |
| --- | --- | --- |
| GET | `/api/health` | `{ "ok": true }` |
| GET | `/api/exhibits` | Catalogue du musée (KV, initialisé depuis `web/public/data/exhibits.json`). |
| POST | `/api/exhibits` | Ajoute une œuvre validée (`422 { errors }` sinon). |
| GET | `/api/state` | `{ litRooms }` : salles allumées. |
| POST | `/api/rooms/:id/light` | Allume une salle connue (`404` sinon). |
| POST | `/api/guard` | Défi du gardien (IA Groq ; `503` sans clé). |
| * | `/api/docagent/*` | Bureau du conservateur (IA Groq). |
| GET | toute autre page | `curl/`, `wget/`, `httpie/` reçoivent une page texte ; les navigateurs reçoivent la SPA. |

Le Worker **n'a aucune route P2P ni Data Detective**.

---

## 4. Data Detective : les 14 endpoints

Base : `http://127.0.0.1:4000/api/v1` par défaut (`PORT=4000`,
`HOST=127.0.0.1`). Démarrage et variables :
[`services/data-detective/README.md`](../services/data-detective/README.md).
Le contrat machine est servi à `GET /api/v1/openapi.json` (OpenAPI 3.1.0) et
liste exactement ces 14 couples méthode + chemin.

| # | Méthode | Chemin | Succès | Rôle |
| --- | --- | --- | --- | --- |
| 1 | GET | `/api/v1/health` | 200 | État, version, moteur, pilote de stockage, adaptateur, jeu de données. |
| 2 | GET | `/api/v1/openapi.json` | 200 | Contrat OpenAPI 3.1.0. |
| 3 | GET | `/api/v1/cases` | 200 | Cas de l'adaptateur avec valeur initiale, corrigée, statut effectif. |
| 4 | GET | `/api/v1/cases/:caseId/proof` | 200 | Preuve d'un cas d'adaptateur (`dataset`, `case`, `rule`, `calculation`, `sources`, `proofHash`). |
| 5 | POST | `/api/v1/cases/:caseId/replay` | 200 | Rejoue un cas sans toucher la source (corps vide ou `{}`). |
| 6 | POST | `/api/v1/cases/:caseId/decisions` | 201 / 200 | Décision `accepted` ou `flagged` sur un cas d'adaptateur. |
| 7 | GET | `/api/v1/decisions/:decisionId` | 200 | Une décision. |
| 8 | GET | `/api/v1/cases/:caseId/decisions` | 200 | Historique d'un cas (adaptateur **ou** revue). |
| 9 | GET | `/api/v1/decisions` | 200 | Journal global, filtres `?caseId=` et `?reviewId=`. |
| 10 | POST | `/api/v1/replay/custom` | 200 | Rejoue un instantané fourni, **sans le stocker**. |
| 11 | POST | `/api/v1/reviews` | 201 / 200 | Stocke un instantané (revue adressée par contenu) et renvoie le résultat. |
| 12 | GET | `/api/v1/reviews/:reviewId` | 200 | Relit une revue et **revérifie** son `proofHash`. |
| 13 | POST | `/api/v1/reviews/:reviewId/decisions` | 201 / 200 | Décision attachée à une revue. |
| 14 | GET | `/api/v1/cases/:caseId/reviews/latest` | 200 | Dernière revue d'un dossier, avec dernière décision et historique. |

`OPTIONS` répond `204` sur toutes les routes (préflight CORS). Une méthode
non prévue répond `405` avec l'en-tête `Allow`.

### Règles du moteur

`ruleType` ∈ `sum_deduplicate`, `avg_exclude_missing`, `sum_filter_range`,
`rank_dedupe_votes`. Seule `rank_dedupe_votes` accepte un tableau `items` en
plus de `records`.

### Cas d'adaptateur contre dossiers de revue

- Les **cas d'adaptateur** (démo : `case-dup-arnm`, `case-missing-geotherm`)
  passent par les routes 3 à 6.
- Les **dossiers de revue** (`case-planet-duplicates`, `case-soul-counter`,
  `case-hof-ranking`) passent par les routes 11 à 14. Ils ne sont **pas** des
  cas d'adaptateur : `GET /api/v1/cases/case-planet-duplicates/proof` répond
  `404 CASE_NOT_FOUND`.
- `POST /api/v1/reviews` refuse un `caseId` d'adaptateur (`422`, champ
  `caseId`) et refuse de changer la règle d'un dossier existant (`422`, champ
  `ruleType`).
- `reviewId` = `rev_` + les 32 premiers caractères hexadécimaux du `proofHash`.
  Le même instantané renvoie donc toujours la même revue.

### Corps de `POST /api/v1/reviews` pour les planètes

```json
{
  "caseId": "case-planet-duplicates",
  "ruleType": "sum_deduplicate",
  "records": [
    { "recordId": "planete-a", "planetName": "Europa",   "value": 1, "gallery": "solar-system" },
    { "recordId": "planete-b", "planetName": "Titan",    "value": 1, "gallery": "solar-system" },
    { "recordId": "planete-c", "planetName": "Europa",   "value": 1, "gallery": "solar-system" },
    { "recordId": "planete-d", "planetName": "Ganymède", "value": 1, "gallery": "solar-system" }
  ],
  "config": {
    "valueField": "value",
    "recordIdField": "recordId",
    "uniqueKeyFields": ["planetName"],
    "galleryField": "gallery",
    "unit": "planètes",
    "entityLabelSingular": "planète",
    "entityLabelPlural": "planètes"
  }
}
```

C'est exactement ce qu'envoie `verifyPlanetDuplicates` (`PLANET_CONFIG` dans
`planetDetective.ts`). Le client valide chaque fiche avant l'envoi :
`recordId` de la forme `planete-[a-z]+`, `planetName` valide (2 à 32 lettres,
chiffres, espace, `'` ou `-`), `value === 1`, `gallery === "solar-system"`,
puis reconstruit chaque fiche champ par champ.

---

## 5. En-têtes CORS, idempotence et erreurs

### En-têtes envoyés sur chaque réponse

| En-tête | Valeur |
| --- | --- |
| `Access-Control-Allow-Origin` | `*` par défaut ; voir `CORS_ORIGIN` ci-dessous |
| `Access-Control-Allow-Methods` | `GET, POST, OPTIONS` |
| `Access-Control-Allow-Headers` | `Content-Type, Idempotency-Key` |
| `Access-Control-Expose-Headers` | `Location, Content-Location, Idempotent-Replayed, X-Request-Id` |
| `X-Request-Id` | Repris de la requête s'il respecte `^[\w.:-]{1,128}$`, sinon UUID |
| `X-Content-Type-Options` | `nosniff` |
| `Cache-Control` | `no-store` |
| `Access-Control-Max-Age` | `600` (préflight `OPTIONS` uniquement) |

`CORS_ORIGIN` :

- `*` (défaut) : toute origine.
- une seule origine : toujours renvoyée, avec `Vary: Origin`.
- liste séparée par des virgules : l'origine de la requête est renvoyée si elle
  figure dans la liste, sinon **aucun** `Access-Control-Allow-Origin` (vérifié :
  `Origin: https://evil.example` → seulement `Vary: Origin`).

### Créations et idempotence

| Situation | Statut | En-têtes |
| --- | --- | --- |
| Nouvelle revue ou décision | `201 Created` | `Location: /api/v1/reviews/rev_…` ou `/api/v1/decisions/dec_…` |
| Même instantané (revue) ou même décision rejouée | `200 OK` | `Idempotent-Replayed: true`, `Content-Location: …` |
| Même `Idempotency-Key`, contenu différent | `409 IDEMPOTENCY_CONFLICT` | — |

Pour les décisions, la clé vient de l'en-tête `Idempotency-Key` (1 à 255
caractères ASCII imprimables) ou, à défaut, du champ `idempotencyKey` du corps.
Sans clé, une décision est aussi dédupliquée si elle est identique à la
**dernière** décision du même périmètre (cas + revue) : même choix, même motif
et même auteur normalisés, même `proofHash`. Le client web calcule une clé déterministe
`planets-<fnv1a64>-<fnv1a64>` (`planetDecisionIdempotencyKey`).

Décision : `decision` ∈ `accepted` | `flagged`, `reason` de 5 à 1000
caractères (obligatoire, même pour accepter), `actor` optionnel ≤ 120
caractères (défaut `Jury BGH`).

### Format d'erreur

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": { "field": "reason" } } }
```

| Statut | `code` | Exemple vérifié |
| --- | --- | --- |
| 400 | `INVALID_JSON` | corps `{oops` |
| 404 | `ROUTE_NOT_FOUND` | `GET /api/v1/nope` |
| 404 | `CASE_NOT_FOUND` | `GET /api/v1/cases/case-planet-duplicates/proof` |
| 404 | `REVIEW_NOT_FOUND` | revue inconnue, ou `reviews/latest` d'un dossier vide |
| 404 | `DECISION_NOT_FOUND` | `GET /api/v1/decisions/dec_inconnu` |
| 405 | `METHOD_NOT_ALLOWED` | `DELETE /api/v1/reviews` → `Allow: POST, OPTIONS` |
| 409 | `IDEMPOTENCY_CONFLICT` | même clé, décision différente |
| 413 | `PAYLOAD_TOO_LARGE` | corps > 64 Kio (décisions, rejeu) ou > 512 Kio (revues, rejeu personnalisé) |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Content-Type: text/plain` |
| 422 | `VALIDATION_ERROR` | `records: []`, motif trop court, `caseId` d'adaptateur, changement de règle |
| 500 | `INTERNAL_ERROR` | instantané stocké qui ne reproduit plus son `proofHash` |
| 501 | `NOT_IMPLEMENTED` | stockage sans méthodes de revue |
| 503 | `SERVICE_UNAVAILABLE` | service en cours d'arrêt |

Côté navigateur, `verifyPlanetDuplicates` bascule en local sur `404`, `405`,
`501`, une panne réseau ou un délai dépassé (4 s par défaut), et lève
`PlanetCheckError` sur `400`, `413`, `415`, `422`.

---

## 6. Exemples curl vérifiés

> **Windows et UTF-8.** Les noms `Ganymède`, `planètes` contiennent des
> accents. Mettez le corps dans un fichier enregistré en **UTF-8 sans BOM** et
> envoyez-le avec `--data-binary @fichier.json` : contrairement à `-d`,
> `--data-binary` transmet les octets tels quels. Sous PowerShell, appelez
> `curl.exe` (et non l'alias `curl` de Windows PowerShell 5.1) ; un JSON écrit
> en ligne de commande peut être réencodé dans la page de code de la console.

Les exemples supposent `B=http://127.0.0.1:4000` et le corps de la
[section 4](#corps-de-post-apiv1reviews-pour-les-planètes) enregistré dans
`planet.json`.

### 6.1 Santé

```bash
curl -s $B/api/v1/health
```

```json
{"status":"ok","service":"data-detective-service","version":"1.0.0","engineVersion":"1.0.0",
 "storageDriver":"sqlite","adapter":{"id":"museum-demo","version":"1.0.0"},
 "dataset":{"datasetId":"musee-humanite-2006-2046-demo-v1", "...": "..."},
 "timestamp":"2026-12-04T04:00:52.687Z"}
```

### 6.2 Créer la revue des planètes

```bash
curl -s -i -X POST $B/api/v1/reviews \
  -H "Content-Type: application/json" \
  --data-binary @planet.json
```

```http
HTTP/1.1 201 Created
Location: /api/v1/reviews/rev_9143e393a841ca74486da04edfa6a8bc
```

```json
{
  "deduplicated": false,
  "review": {
    "reviewId": "rev_9143e393a841ca74486da04edfa6a8bc",
    "caseId": "case-planet-duplicates",
    "ruleType": "sum_deduplicate",
    "proofHash": "9143e393a841ca74486da04edfa6a8bc2ef26a31283e8ecf075d40ea21280167",
    "createdAt": "…"
  },
  "result": {
    "sourceDataPreserved": true,
    "rule": { "ruleType": "sum_deduplicate", "...": "..." },
    "anomaly": {
      "type": "duplicate",
      "severity": "high",
      "summary": "1 doublon exact détecté : planete-c duplique planete-a (planetName = \"Europa\").",
      "faultyRecords": [{ "recordId": "planete-c", "issue": "duplicate", "duplicateOf": "planete-a", "excludedValue": 1, "...": "..." }]
    },
    "comparison": {
      "initialValue": 4,
      "estimatedCorrectedValue": 3,
      "delta": -1,
      "deltaPercent": -25,
      "percentBase": "initial",
      "unit": "planètes"
    },
    "reproducibility": {
      "proofHash": "9143e393a841ca74486da04edfa6a8bc2ef26a31283e8ecf075d40ea21280167",
      "engineVersion": "1.0.0"
    }
  },
  "latestDecision": null,
  "decisions": []
}
```

Renvoyer le même fichier donne `200 OK`, `Idempotent-Replayed: true`,
`Content-Location: /api/v1/reviews/rev_9143e393a841ca74486da04edfa6a8bc` et
`"deduplicated": true`.

### 6.3 Décider sur la revue

```bash
printf '%s' '{"decision":"accepted","reason":"Correction acceptée : doublon de nom de planète exclu.","actor":"Visiteur"}' > dec.json
curl -s -i -X POST $B/api/v1/reviews/rev_9143e393a841ca74486da04edfa6a8bc/decisions \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: planets-demo-0001" \
  --data-binary @dec.json
```

```http
HTTP/1.1 201 Created
Location: /api/v1/decisions/dec_<uuid>
```

Réponse : `{ deduplicated, decision, review, decisions }`. La décision porte
`caseId: "case-planet-duplicates"`, `reviewId`, `initialValue: 4`,
`estimatedCorrectedValue: 3`, `delta: -1` et le `proofHash` de la revue.

- Même commande rejouée → `200`, `Idempotent-Replayed: true`.
- Même clé avec `"decision":"flagged"` → `409 IDEMPOTENCY_CONFLICT`.

### 6.4 Relire

```bash
curl -s $B/api/v1/reviews/rev_9143e393a841ca74486da04edfa6a8bc
curl -s $B/api/v1/cases/case-planet-duplicates/reviews/latest
curl -s $B/api/v1/cases/case-planet-duplicates/decisions
curl -s "$B/api/v1/decisions?reviewId=rev_9143e393a841ca74486da04edfa6a8bc"
curl -s $B/api/v1/decisions/dec_<uuid>
```

Les deux premières renvoient `{ review, snapshot, result, latestDecision,
decisions }` après avoir **recalculé** le `proofHash` depuis l'instantané
stocké. La troisième renvoie `{ caseId, total, latestDecision, decisions }`, la
quatrième `{ total, decisions }`, la dernière `{ decision }`.

### 6.5 Cas d'adaptateur (démo BGH)

```bash
curl -s $B/api/v1/cases
curl -s $B/api/v1/cases/case-dup-arnm/proof
curl -s -X POST $B/api/v1/cases/case-dup-arnm/replay
curl -s -i -X POST $B/api/v1/cases/case-dup-arnm/decisions \
  -H "Content-Type: application/json" -H "Idempotency-Key: jury-arnm-001" \
  --data-binary '{"decision":"accepted","reason":"Doublon ARNm confirme par le jury.","actor":"Jury BGH"}'
```

| Cas | Règle | Initial | Corrigé | Écart | `proofHash` |
| --- | --- | --- | --- | --- | --- |
| `case-dup-arnm` | `sum_deduplicate` | 3400 | 2550 | −25 % | `ae56fc224fff19d3f9ec58defe555f58a0bb0f50a2bc388f862e3b2507edb794` |
| `case-missing-geotherm` | `avg_exclude_missing` | 210 | 280 | +33,33 % | `2bad66e052f0d04fc40a3d3d33bb570307106567f5d9b8aa5e4c044386a17e6b` |

Après la décision `accepted`, `effectiveStatus` vaut `accepted` et
`effectiveValue` vaut 2550.

### 6.6 Rejeu sans stockage

```bash
# planet.json sans la clé "caseId"
curl -s -X POST $B/api/v1/replay/custom \
  -H "Content-Type: application/json" --data-binary @custom.json
```

Même résultat (4 → 3), mais `proofHash`
`0d13389b2d2372bdd4e1204722e223817f7e0d04e17c3a0ef8fffc4885cba4bb` : sans
`caseId`, l'empreinte diffère de celle de la revue, car le `caseId` fait partie
de l'empreinte d'une revue.

### 6.7 PowerShell

```powershell
$B = "http://127.0.0.1:4000"
curl.exe -s -i -X POST "$B/api/v1/reviews" -H "Content-Type: application/json" --data-binary "@planet.json"
```

---

## 7. Empreintes de référence

Ces trois dossiers sont épinglés dans les tests du service et ont été
reproduits à l'identique par `curl` :

| Dossier | Règle | Instantané | Résultat | `proofHash` | `reviewId` |
| --- | --- | --- | --- | --- | --- |
| `case-planet-duplicates` | `sum_deduplicate` sur `planetName` | Europa, Titan, Europa, Ganymède | 4 → 3 planètes (−25 %) | `9143e393a841ca74486da04edfa6a8bc2ef26a31283e8ecf075d40ea21280167` | `rev_9143e393a841ca74486da04edfa6a8bc` |
| `case-soul-counter` | `sum_deduplicate` sur `participantHash` | `sess-a`/`p1`, `sess-b`/`p1`, `sess-c`/`p2` | 3 → 2 âmes (−33,33 %) | `4ee86bb54bb0b8df29310d367ac34b68fa9ca6adcb6b4cb04b31e09ee238b617` | `rev_4ee86bb54bb0b8df29310d367ac34b68` |
| `case-hof-ranking` | `rank_dedupe_votes` | 2 œuvres, 3 votes dont `v2-doublon-1` | 3 → 2 votes (−33,33 %), le classement change | `7e1bafd2b65131f252d839037331cfda5316ad0fef09b308d241380cd9a8e0ea` | `rev_7e1bafd2b65131f252d839037331cfda` |

Corps du compteur d'âmes :

```json
{
  "caseId": "case-soul-counter",
  "ruleType": "sum_deduplicate",
  "records": [
    { "recordId": "sess-a", "participantHash": "p1", "value": 1, "gallery": "hall" },
    { "recordId": "sess-b", "participantHash": "p1", "value": 1, "gallery": "hall" },
    { "recordId": "sess-c", "participantHash": "p2", "value": 1, "gallery": "hall" }
  ],
  "config": {
    "valueField": "value", "recordIdField": "recordId",
    "uniqueKeyFields": ["participantHash"], "galleryField": "gallery",
    "unit": "âmes", "entityLabelSingular": "âme", "entityLabelPlural": "âmes"
  }
}
```

Corps du panthéon :

```json
{
  "caseId": "case-hof-ranking",
  "ruleType": "rank_dedupe_votes",
  "items": [
    { "id": "black-hole", "title": "La première image d'un trou noir" },
    { "id": "mrna", "title": "Les vaccins à ARNm contre la Covid-19" }
  ],
  "records": [
    { "voteId": "v1", "exhibitId": "black-hole", "peerId": "peer-a", "at": 1000 },
    { "voteId": "v2", "exhibitId": "mrna", "peerId": "peer-b", "at": 2000 },
    { "voteId": "v2-doublon-1", "exhibitId": "mrna", "peerId": "peer-b", "at": 3000 }
  ]
}
```

L'empreinte ne dépend ni de l'horodatage ni de l'ordre des clés JSON
(canonicalisation récursive, SHA-256). Elle inclut `engineVersion` (`1.0.0`) et
le `caseId`.

---

## 8. Stockage côté navigateur

| Support | Clé / base | Contenu | Écrit par |
| --- | --- | --- | --- |
| IndexedDB | base `musee-2046-identity`, magasin `keys` | Paire de clés WebCrypto **non exportable** (Ed25519 ou P-256) | `loadOrCreateIdentity` / `indexedDbKeyStore` |
| IndexedDB | base `musee-2046-room-v1-<roomId>` | Document Yjs du mur (souvenirs, chat) | `openWall` via `y-indexeddb` |
| `sessionStorage` | `musee-2046-planet-name` | Nom de planète de l'onglet | `resolveVisitorPlanetName` |
| `localStorage` | `musee-2046-planet-review` | Dernier `reviewId` (`rev_` + 32 hex) | `verifyPlanetDuplicates` / `saveLastPlanetReviewId` |
| `localStorage` | `musee-2046-planet-decision` | Dernière décision (JSON : `choice`, `reason`, `author`, `decidedAt`, `comparison`, `proofHash`, `source`, `reviewId?`, `decisionId?`, `persisted`) | `submitPlanetDecision` / `savePlanetDecision` |

La présence elle-même n'est **jamais** persistée : une session n'existe que
tant que son onglet est connecté.
