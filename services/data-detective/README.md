# Data Detective — microservice autonome (défi BGH)

Service HTTP déterministe qui **vérifie la fiabilité d'un indicateur**, rejoue
une anomalie **sans modifier la source** et tient un **journal de décisions**
(`accepted` / `flagged`). Dans le Musée 2046, il audite les doublons de noms de
planètes du hall 3D (`case-planet-duplicates`).

- Zéro dépendance npm, aucune étape de build : `node:http`, `node:sqlite`,
  `node:crypto`.
- **Optionnel** : le musée fonctionne sans lui. Le navigateur ne l'appelle que
  sur clic explicite du visiteur et bascule en vérification locale s'il est
  absent.
- Catalogue complet, exemples `curl` vérifiés et empreintes :
  [`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../documentation/MICROSERVICES_AND_ENDPOINTS.md).

## Prérequis

- **Node.js ≥ 22.5.0** (champ `engines`). En dessous, le module intégré
  `node:sqlite` n'existe pas. Vérifié avec Node 22.22.0.
- Aucun `npm install` n'est nécessaire.

## Démarrer

```bash
cd services/data-detective
npm start
# [data-detective] service à l'écoute sur http://127.0.0.1:4000/api/v1
#   (stockage sqlite : …/data/decisions.sqlite, adaptateur museum-demo@1.0.0)
curl -s http://127.0.0.1:4000/api/v1/health
```

`npm start` lance `node --no-warnings=ExperimentalWarning service/src/server.js`
(le drapeau masque l'avertissement « expérimental » de `node:sqlite`).
`Ctrl+C` (SIGINT) ou SIGTERM arrête proprement le serveur puis ferme le
stockage (arrêt forcé après 5 s).

PowerShell, port et base temporaires :

```powershell
cd services/data-detective
$env:PORT = "4123"; $env:DATA_PATH = "$env:TEMP\dd\decisions.sqlite"; npm start
```

Bash, même chose :

```bash
PORT=4123 DATA_PATH=/tmp/dd/decisions.sqlite npm start
```

## Variables d'environnement

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `4000` | Entier 0–65535 (`0` = port libre choisi par l'OS). |
| `HOST` | `127.0.0.1` | Interface d'écoute. Mettez `0.0.0.0` derrière un proxy ou dans un conteneur. |
| `STORAGE_DRIVER` | `sqlite` | `sqlite` ou `json`. |
| `DATA_PATH` | `./data/decisions.sqlite` (ou `./data/decisions.json` en `json`) | Fichier de données, résolu depuis le dossier courant ; le dossier est créé si besoin. |
| `CORS_ORIGIN` | `*` | `*`, une origine, ou une liste séparée par des virgules. |
| `ADAPTER_MODULE` | *(vide)* | Module d'adaptateur externe ; vide = jeu de démonstration du musée. |

`data/`, `*.sqlite`, `*.sqlite-wal` et `*.sqlite-shm` sont ignorés par git
(`services/data-detective/.gitignore`).

### Stockage SQLite (WAL)

Le pilote par défaut ouvre la base avec `PRAGMA journal_mode = WAL` et
`busy_timeout = 2000` ms : les lectures ne bloquent pas l'écriture. WAL crée
deux fichiers voisins (`decisions.sqlite-wal`, `decisions.sqlite-shm`) ; gardez
les trois ensemble et placez `DATA_PATH` sur un **disque local** (WAL ne
fonctionne pas sur un partage réseau). Si `node:sqlite` ne peut pas être
chargé, le service bascule automatiquement sur le pilote JSON (écriture
atomique par renommage) dans un fichier `.json` voisin.

### CORS

Le navigateur du visiteur appelle le service **directement** (le Worker
Cloudflare ne relaie rien), donc CORS doit autoriser l'origine du site :

| Contexte | `CORS_ORIGIN` conseillé |
| --- | --- |
| Démo locale (Vite sur `:5173`) | `*` (défaut) ou `http://localhost:5173` |
| Production | l'origine exacte du site, par exemple `https://musee-2046.quitaquota.workers.dev` |
| Plusieurs sites | `https://a.example,https://b.example` |

Avec une liste, une origine absente ne reçoit **aucun**
`Access-Control-Allow-Origin` (le navigateur bloque la réponse). Le préflight
`OPTIONS` répond `204` avec `Access-Control-Max-Age: 600`. Les en-têtes
exposés au JavaScript sont `Location`, `Content-Location`,
`Idempotent-Replayed` et `X-Request-Id`.

Côté client, `web/.env.example` documente `VITE_DETECTIVE_URL` (par exemple
`http://127.0.0.1:4000`). Le client n'accepte que `https:`, ou `http:` sur
`localhost` / `127.0.0.1`.

## Endpoints

Préfixe `/api/v1`. Le contrat OpenAPI 3.1.0 est servi par le service lui-même.

| Méthode | Chemin | Succès | Rôle |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | 200 | État, versions, pilote, adaptateur, jeu de données. |
| GET | `/api/v1/openapi.json` | 200 | Contrat OpenAPI. |
| GET | `/api/v1/cases` | 200 | Cas de l'adaptateur. |
| GET | `/api/v1/cases/:caseId/proof` | 200 | Preuve d'un cas d'adaptateur. |
| POST | `/api/v1/cases/:caseId/replay` | 200 | Rejeu sans effet de bord. |
| POST | `/api/v1/cases/:caseId/decisions` | 201 / 200 | Décision sur un cas d'adaptateur. |
| GET | `/api/v1/decisions/:decisionId` | 200 | Une décision. |
| GET | `/api/v1/cases/:caseId/decisions` | 200 | Historique d'un cas ou d'un dossier de revue. |
| GET | `/api/v1/decisions` | 200 | Journal global (`?caseId=`, `?reviewId=`). |
| POST | `/api/v1/replay/custom` | 200 | Rejeu d'un instantané fourni, non stocké. |
| POST | `/api/v1/reviews` | 201 / 200 | Revue persistée d'un instantané (ex. `case-planet-duplicates`). |
| GET | `/api/v1/reviews/:reviewId` | 200 | Relecture + revérification du `proofHash`. |
| POST | `/api/v1/reviews/:reviewId/decisions` | 201 / 200 | Décision sur une revue. |
| GET | `/api/v1/cases/:caseId/reviews/latest` | 200 | Dernière revue d'un dossier. |

`201` porte `Location`. Un rejeu idempotent répond `200` avec
`Idempotent-Replayed: true` et `Content-Location`. Une même
`Idempotency-Key` avec un contenu différent répond `409 IDEMPOTENCY_CONFLICT`.
Toutes les erreurs ont la forme
`{ "error": { "code", "message", "details" } }`.

Exemple minimal (corps complet dans la documentation ; enregistrez-le en UTF-8
et utilisez `--data-binary` sous Windows) :

```bash
curl -s -i -X POST http://127.0.0.1:4000/api/v1/reviews \
  -H "Content-Type: application/json" --data-binary @planet.json
# HTTP/1.1 201 Created
# Location: /api/v1/reviews/rev_9143e393a841ca74486da04edfa6a8bc
```

## Tests

```bash
cd services/data-detective
npm test              # moteur puis service
npm run test:engine   # 38 tests (node:test)
npm run test:service  # 82 tests : vrais serveurs sur le port 0, dossiers temporaires, SQLite et JSON
```

Résultat observé le 2026-12-04 : 38/38 et 82/82 réussis. Les tests créent
leurs données dans le dossier temporaire du système, pas dans `data/`.

## Structure

```text
services/data-detective/
├── package.json            # scripts start / test, engines node >= 22.5.0
├── engine/                 # cœur de calcul pur et déterministe
│   └── src/                # rules.js, ranking.js, replay.js, canonical.js, adapter.js…
│       └── datasets/       # adaptateur de démonstration du musée
└── service/
    ├── openapi.json        # contrat servi à /api/v1/openapi.json
    └── src/                # app.js (routes), config.js, server.js, store/ (sqlite, json)
```

## Brancher une autre source

`ADAPTER_MODULE` pointe vers un module ESM (chemin relatif, absolu ou nom de
paquet) qui exporte `createAdapter(config)` ou un export par défaut. L'objet
renvoyé doit implémenter `{ id, version, getDatasetMetadata(), listCases(),
getCaseSnapshot(caseId) }`. Les dossiers de revue (`POST /api/v1/reviews`) ne
passent pas par l'adaptateur : leurs `caseId` doivent justement être
**différents** des cas de l'adaptateur.
