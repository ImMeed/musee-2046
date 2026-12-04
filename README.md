# Musée 2046 — Nuit de l'Info 2026

**Le Musée des réussites de l'Humanité (2006–2046)**, visité depuis un hall en
3D ouvert sur un système solaire. Ce dépôt réunit le sujet national, le défi
AXOPEN « Débranchez le serveur ! », le défi BGH Data Detective et les autres
défis du musée.

> **Jury : par où commencer ?**
>
> 1. Ce fichier (vue d'ensemble, lancement, tests).
> 2. [Démo jury en 60 secondes](web/src/defis/visitors/README.md#démo-jury-en-60-secondes).
> 3. [Microservices et endpoints](documentation/MICROSERVICES_AND_ENDPOINTS.md) :
>    architecture, 14 routes Data Detective, exemples `curl` vérifiés.

- Production : <https://musee-2046.quitaquota.workers.dev>
- Dépôt : <https://github.com/ImMeed/musee-2046>

---

## Sommaire

- [Ce que le jury peut évaluer](#ce-que-le-jury-peut-évaluer)
- [Architecture en une minute](#architecture-en-une-minute)
- [Documentation](#documentation)
- [Lancer en local](#lancer-en-local)
- [Tests et vérifications](#tests-et-vérifications)
- [Déploiement en production](#déploiement-en-production)
- [Arborescence](#arborescence)

---

## Ce que le jury peut évaluer

### Sujet national — le hall 3D du système solaire

Un hall en pyramide (React Three Fiber, Three.js) sous un ciel qui ne contient
au départ que le Soleil. Chaque **visiteur connecté** y fait apparaître sa
propre planète (Europa, Titan, Kepler-442b…, la vôtre mise en valeur par un
anneau et le badge `★ VOUS`), annoncée par une carte « verre dépoli »
(`.glass`) à l'arrivée, puis retirée dès son départ. Parcours guidé sur
`/visite`, salles sur `/salles`, crédits des modèles sur `/credits`.

Code : `web/src/hall3d/` (scène, `scene/SolarSystem.tsx`), `web/src/hall/`,
`web/src/tour/`.

### Défi AXOPEN — « Débranchez le serveur ! »

La présence et le mur des visiteurs fonctionnent **sans serveur applicatif** :
découverte par 4 relais Nostr publics, échanges directs WebRTC (Trystero),
annonces signées Ed25519 / P-256, mur partagé en CRDT Yjs persisté dans
IndexedDB. Le Worker n'a **aucune** route P2P.

- Preuve en trois piliers (temps, coût, souveraineté) et limites :
  [`web/src/defis/visitors/README.md`](web/src/defis/visitors/README.md#défi-axopen--les-trois-piliers)
- Référence technique : [`web/src/p2p/README.md`](web/src/p2p/README.md)

### Défi BGH — Data Detective

Microservice Node autonome et déterministe : il vérifie un indicateur, rejoue
l'anomalie sans toucher la source, produit une preuve `proofHash` (SHA-256) et
tient un journal de décisions. Dans le musée, il audite les **doublons de noms
de planètes** (`case-planet-duplicates`) : Europa, Titan, Europa, Ganymède →
4 → 3 planètes (−25 %).

- Service : [`services/data-detective/README.md`](services/data-detective/README.md)
- Les 14 endpoints, en-têtes et exemples vérifiés :
  [`documentation/MICROSERVICES_AND_ENDPOINTS.md`](documentation/MICROSERVICES_AND_ENDPOINTS.md#4-data-detective--les-14-endpoints)
- Parcours d'audit : [`web/src/defis/visitors/README.md`](web/src/defis/visitors/README.md#défi-bgh--audit-des-doublons-de-planètes)

### Les autres défis du hall

Chaque défi est un objet cliquable du hall (`web/src/defis/registry.ts`) :

| Défi | Dans le hall | Code |
| --- | --- | --- |
| Les salles | Arche vers les salles du musée | `web/src/defis/musee/` |
| Le gardien | Guérite du gardien, dialogue IA (Groq) | `web/src/defis/guard/`, `server/src/guard/` |
| Le terminal | Vieux terminal : le site se visite aussi en `curl` (pages texte) | `web/src/defis/terminal/`, `server/src/terminal/` |
| Le bureau du conservateur | Machine à écrire, relecture IA des fiches | `web/src/defis/docagent/`, `server/src/docagent/` |
| Le panthéon | Classement des œuvres par votes, doublons de vote exclus | `web/src/defis/halloffame/` |
| Le mur des visiteurs | Présence et mur pair-à-pair | `web/src/defis/visitors/`, `web/src/p2p/` |

Essai du terminal :

```bash
curl https://musee-2046.quitaquota.workers.dev
```

---

## Architecture en une minute

| Bloc | Où | Rôle |
| --- | --- | --- |
| Navigateur | `web/` (React 19, Vite, Tailwind, R3F) | Hall 3D, défis, présence et mur P2P. |
| Worker Cloudflare | `server/` (Workers Free) | Sert le site, `/api/exhibits` (KV), `/api/state` (`litRooms`), défis IA (Groq). |
| Data Detective | `services/data-detective/` (Node ≥ 22.5) | Optionnel. Revues et décisions sur les doublons. Appelé directement par le navigateur, sur clic. |

Diagramme Mermaid complet :
[`documentation/MICROSERVICES_AND_ENDPOINTS.md`](documentation/MICROSERVICES_AND_ENDPOINTS.md#1-architecture).

---

## Documentation

| Document | Contenu |
| --- | --- |
| [`documentation/MICROSERVICES_AND_ENDPOINTS.md`](documentation/MICROSERVICES_AND_ENDPOINTS.md) | Architecture, routes du Worker, 14 routes Data Detective, CORS, idempotence, erreurs, `curl` vérifiés, empreintes, stockage navigateur. |
| [`services/data-detective/README.md`](services/data-detective/README.md) | Démarrage autonome, variables d'environnement, SQLite WAL, CORS, tests. |
| [`web/src/p2p/README.md`](web/src/p2p/README.md) | API P2P, signatures, réparation du mur, liste blanche de 4 champs, limites NAT/TURN. |
| [`web/src/defis/visitors/README.md`](web/src/defis/visitors/README.md) | Preuve AXOPEN, audit BGH, démo jury en 60 s. |

---

## Lancer en local

Prérequis : **Node.js ≥ 22.5** (exigé par Data Detective ; suffisant pour
tout le reste) et npm.

### Front seul (hall 3D + P2P)

```bash
cd web
npm install
cp .env.example .env.local     # VITE_DETECTIVE_URL=http://127.0.0.1:4000 (optionnel)
npm run dev                    # http://localhost:5173
```

Vite ne relaie pas `/api/*` : le hall 3D et le P2P fonctionnent, mais le
catalogue et les défis IA demandent le Worker (ci-dessous).

### Site complet avec le Worker

```bash
cd web && npm install && npm run build      # produit web/dist
cd ../server && npm install
npm run dev                                 # wrangler dev, http://localhost:8787
```

Les défis IA lisent le secret `GROQ_API_KEY` (fichier `server/.dev.vars` en
local, ignoré par git). Sans clé, ils répondent `503` et le reste du musée
fonctionne.

### Data Detective (optionnel)

```bash
cd services/data-detective
npm start                                   # http://127.0.0.1:4000/api/v1
curl -s http://127.0.0.1:4000/api/v1/health
```

Aucun `npm install`. Variables (`PORT`, `HOST`, `STORAGE_DRIVER`, `DATA_PATH`,
`CORS_ORIGIN`, `ADAPTER_MODULE`) :
[`services/data-detective/README.md`](services/data-detective/README.md#variables-denvironnement).

### Tester le P2P

Ouvrez deux onglets — de préférence une fenêtre normale et une fenêtre privée —
sur `http://localhost:5173/?planet=Europa` : chaque onglet voit arriver l'autre
Europa, marquée comme doublon. Le contexte sécurisé est requis (`localhost` ou
HTTPS) ainsi qu'un accès Internet pour les relais Nostr.

---

## Tests et vérifications

| Paquet | Commande | Résultat observé (2026-12-04) |
| --- | --- | --- |
| Data Detective | `cd services/data-detective && npm test` | moteur 38/38, service 82/82 |
| P2P web | `cd web && npx vitest run src/p2p` | 12 fichiers, 163/163 |
| Web (tout) | `cd web && npm test` | Vitest + jsdom |
| Web | `cd web && npm run build` | `tsc -b` puis `vite build` |
| Web | `cd web && npm run lint` | oxlint |
| Worker | `cd server && npm test` | 7 fichiers, 60/60 |
| Worker | `cd server && npm run typecheck` / `npm run lint` | `tsc --noEmit` / oxlint |
| Production | `pwsh scripts/smoke.ps1` | santé, catalogue, HTML et texte `curl` |

---

## Déploiement en production

```powershell
pwsh scripts/deploy.ps1     # web: npm run build, puis server: npx wrangler deploy
pwsh scripts/smoke.ps1      # vérifie https://musee-2046.quitaquota.workers.dev
```

- Cible : Cloudflare **Workers Free**, nom `musee-2046`
  (`server/wrangler.jsonc`), assets `../web/dist`, KV `MUSEUM_KV`, variable
  `GROQ_MODEL`.
- Secret : `npx wrangler secret put GROQ_API_KEY` (depuis `server/`).
- Le P2P ne demande **aucun** déploiement : il vit dans le bundle web.
- Data Detective se déploie à part, sur n'importe quel hôte Node ≥ 22.5,
  derrière HTTPS (le client refuse `http:` hors `localhost`), avec
  `CORS_ORIGIN` fixé à l'origine du site et un `DATA_PATH` sur disque
  persistant. Renseignez ensuite `VITE_DETECTIVE_URL` avant `npm run build`.

---

## Arborescence

```text
.
├── README.md                     # ce fichier
├── documentation/                # documentation transverse
├── scripts/                      # deploy.ps1, smoke.ps1
├── server/                       # Worker Cloudflare (TypeScript)
├── services/
│   └── data-detective/           # microservice BGH (Node, zéro dépendance)
└── web/                          # site React + hall 3D
    └── src/
        ├── defis/                # un dossier par défi du hall
        ├── hall/  hall3d/        # hall 2D/3D, HUD, notifications
        ├── p2p/                  # présence, planètes, mur, Data Detective
        └── shared/               # état partagé (museum, solarPresence)
```

> Attention : `.gitignore` ignore tout dossier nommé `docs/`, quelle que soit sa
> profondeur. La documentation versionnée vit dans `documentation/` et dans
> les `README.md`.
