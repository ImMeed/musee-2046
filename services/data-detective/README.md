# Data Detective — microservice autonome (défi BGH)

Service HTTP qui vérifie un indicateur, **rejoue** une anomalie sur une copie des données et garde
le **journal des décisions** (accepter la correction ou la laisser signalée, avec un motif).
Dans Musée 2046, il contrôle deux chiffres produits en P2P :

- le **Hall of Fame** (`case-hof-ranking`, règle `rank_dedupe_votes`) : un vote par visiteur et par pièce ;
- le **Compteur d'âmes** (`case-soul-counter`, règle `sum_deduplicate`) : une âme = un navigateur.

Le service est indépendant du Worker Cloudflare : le navigateur l'appelle directement (CORS), et
**uniquement** quand le visiteur clique pour vérifier. Il ne reçoit que des instantanés figés et
pseudonymisés (`p1`, `p2`, …), jamais le flux de votes ou de présence.

Catalogue complet des routes, codes et exemples réels :
[`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../documentation/MICROSERVICES_AND_ENDPOINTS.md).

## Contenu

```
services/data-detective/
  package.json          ← scripts start / test (zéro dépendance npm)
  engine/               ← moteur pur et déterministe (règles, preuve, rejeu, proofHash)
    src/datasets/museum-demo-adapter.js   ← jeu de démonstration (case-dup-arnm, case-missing-geotherm)
    test/engine.test.js
  service/              ← serveur node:http
    openapi.json        ← contrat OpenAPI 3.1, servi sur /api/v1/openapi.json
    src/app.js          ← createService({ adapter, storage, clock, corsOrigin }) → handler
    src/config.js       ← variables d'environnement, chargement de l'adaptateur
    src/server.js       ← point d'entrée, arrêt propre (SIGINT / SIGTERM)
    src/store/          ← SqliteStore (WAL) et JsonStore (écriture atomique)
    test/service.test.js
```

## Démarrer

Node.js **≥ 22.5.0** (pour `node:sqlite`). Aucune installation : pas de dépendance npm.

```sh
cd services/data-detective
npm start          # http://127.0.0.1:4000/api/v1
npm test           # moteur puis service (node:test)
```

Au démarrage, le service affiche par exemple :

```
[data-detective] service à l'écoute sur http://127.0.0.1:4000/api/v1 (stockage sqlite : …\data\decisions.sqlite, adaptateur museum-demo@1.0.0)
```

Tests séparés : `npm run test:engine`, `npm run test:service`.

Pour que le site l'utilise en développement, renseignez `web/.env.local` :

```sh
VITE_DETECTIVE_URL=http://127.0.0.1:4000
```

Variable vide ou absente : les panneaux restent en mode local (calcul dans le navigateur, décision gardée
sur l'appareil). Le client P2P n'accepte que `https://`, ou `http://` sur `localhost` / `127.0.0.1`.

## Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `4000` | Port d'écoute (entier 0–65535 ; `0` = port libre) |
| `HOST` | `127.0.0.1` | Interface d'écoute. Mettez `0.0.0.0` pour exposer le service |
| `STORAGE_DRIVER` | `sqlite` | `sqlite` ou `json` |
| `DATA_PATH` | `./data/decisions.sqlite` (`./data/decisions.json` en `json`) | Fichier de stockage, relatif au dossier courant |
| `CORS_ORIGIN` | `*` | Origine autorisée, ou liste séparée par des virgules |
| `ADAPTER_MODULE` | vide (jeu démo Musée) | Module d'adaptateur externe exportant `createAdapter(config)` ou un export par défaut |

> Il n'existe pas de variable `CASE_ADAPTER` : l'adaptateur se choisit avec `ADAPTER_MODULE`.
> Les dossiers `case-soul-counter` et `case-hof-ranking` n'ont pas besoin d'adaptateur : ils sont créés
> par `POST /api/v1/reviews`.

Exemple en production :

```sh
HOST=0.0.0.0 PORT=8080 CORS_ORIGIN=https://musee-2046.quitaquota.workers.dev \
DATA_PATH=/var/lib/data-detective/decisions.sqlite npm start
```

Le dossier `data/` créé au premier lancement contient le journal : ne le committez pas.

## Endpoints `/api/v1`

| Méthode | Chemin | Rôle |
|---|---|---|
| `GET` | `/api/v1/health` | État, versions, pilote de stockage |
| `GET` | `/api/v1/openapi.json` | Contrat OpenAPI |
| `GET` | `/api/v1/cases` | Cas de l'adaptateur avec résumé et `proofHash` |
| `GET` | `/api/v1/cases/:caseId/proof` | Preuve d'un cas |
| `POST` | `/api/v1/cases/:caseId/replay` | Rejeu de l'anomalie (corps vide ou `{}`) |
| `POST` | `/api/v1/cases/:caseId/decisions` | Décision `accepted` / `flagged` + motif |
| `GET` | `/api/v1/cases/:caseId/decisions` | Journal d'un cas |
| `GET` | `/api/v1/decisions` | Toutes les décisions (`?caseId=`, `?reviewId=`) |
| `GET` | `/api/v1/decisions/:decisionId` | Une décision |
| `POST` | `/api/v1/replay/custom` | Rejeu sans persistance (4 règles) |
| `POST` | `/api/v1/reviews` | Persiste un instantané et sa preuve |
| `GET` | `/api/v1/reviews/:reviewId` | Relit une revue et revérifie son `proofHash` |
| `POST` | `/api/v1/reviews/:reviewId/decisions` | Décision sur une revue |
| `GET` | `/api/v1/cases/:caseId/reviews/latest` | Dernière revue d'un dossier |

Règles : `sum_deduplicate`, `avg_exclude_missing`, `sum_filter_range`, `rank_dedupe_votes`.
Erreurs : `{ "error": { "code", "message", "details" } }` avec `400`, `404`, `405` (+ `Allow`), `409`,
`413`, `415`, `422`, `500`, `501`, `503`.

Essai rapide :

```sh
curl -s http://127.0.0.1:4000/api/v1/health
curl -s http://127.0.0.1:4000/api/v1/cases
curl -s http://127.0.0.1:4000/api/v1/cases/case-soul-counter/reviews/latest
```

## Garanties

- **Données sources préservées** : chaque calcul tourne sur une copie (`structuredClone`) ;
  la réponse porte `sourceDataPreserved: true`.
- **Preuve reproductible** : `proofHash` = SHA-256 d'une forme canonique du calcul, sans horodatage.
  Une revue a l'identifiant `rev_` + 32 premiers caractères hex du `proofHash`. À chaque `GET`, le service
  recalcule le `proofHash` depuis l'instantané stocké ; un instantané altéré renvoie `500`.
- **Idempotence** : en-tête `Idempotency-Key` (1–255 caractères ASCII). Même clé, même contenu →
  `200` + `Idempotent-Replayed: true` ; contenu différent → `409 IDEMPOTENCY_CONFLICT`.
- **Une règle par dossier** : un `caseId` de revue garde sa règle ; un `caseId` de l'adaptateur
  (`case-dup-arnm`) est refusé sur `/reviews` (`422`).
- **Limites** : 64 Kio par corps (rejeu de cas, décisions), 512 Kio pour `/replay/custom` et `/reviews`,
  10 000 fiches par calcul, champs inconnus refusés.

## Sécurité CORS

Le navigateur appelle le service directement, sans cookie (`credentials: "omit"`) ni référent.
Le service ne lit aucun cookie et ne gère pas de session.

- `CORS_ORIGIN=*` (défaut) convient au développement local.
- En ligne, limitez à l'origine du musée : `CORS_ORIGIN=https://musee-2046.quitaquota.workers.dev`.
  Avec plusieurs origines (`https://a.example,https://b.example`), le service renvoie l'origine de la
  requête si elle figure dans la liste, avec `Vary: Origin`.
- En-têtes autorisés : `Content-Type`, `Idempotency-Key`. En-têtes exposés : `Location`,
  `Content-Location`, `Idempotent-Replayed`, `X-Request-Id`.
- CORS ne protège que les navigateurs. Le service n'a pas d'authentification : n'exposez pas `HOST=0.0.0.0`
  sans pare-feu ou proxy si le journal doit rester fiable.

## Pourquoi un service Node et pas le Worker Cloudflare

Le service persiste revues et décisions avec **`node:sqlite`** (SQLite en mode WAL). Cloudflare Workers
n'a ni `node:sqlite` ni système de fichiers inscriptible, et le Worker du musée est limité à 10 ms CPU par
requête. Data Detective tourne donc sur n'importe quel hôte Node ≥ 22.5 (machine locale, VM, conteneur),
**hors** Cloudflare Workers.

Si `node:sqlite` ne se charge pas, le service passe automatiquement au stockage JSON atomique
(même chemin avec l'extension `.json`) et l'écrit dans les journaux. `STORAGE_DRIVER=json` force ce mode.
