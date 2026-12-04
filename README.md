# Musée 2046 — le musée des réussites de l'Humanité (2006–2046)

Nuit de l'Info 2026. Vous avez tapé un prompt dans une IA obscure, vous avez vu 2046, vous êtes revenu,
et vos souvenirs du futur s'effacent. Musée 2046 les rassemble : un hall sombre, cinq salles, des
exposés réels (2006–2026, sourcés) et imaginés (2027–2046).

Site en ligne : **https://musee-2046.quitaquota.workers.dev**
Version texte : `curl -sL https://musee-2046.quitaquota.workers.dev`

## Les défis, dans un seul musée

Aucun défi n'est une application à part : chacun lit ou écrit **les mêmes données du musée**
(`web/public/data/exhibits.json` + `useMuseum()`). Chaque défi s'ouvre depuis un objet du hall ou le menu « Défis ».

| Défi | Objet du hall | Ce que le jury teste | Code | Doc |
|---|---|---|---|---|
| **Sujet national** : le musée | L'arche vers les salles | 5 salles thématiques, pages salle et exposé, clavier, contraste | `web/src/museum`, `web/src/defis/musee` | — |
| **AXOPEN — Débranchez le serveur !** | Le mur des visiteurs | Présence, souvenirs, chat et votes de navigateur à navigateur ; Compteur d'âmes | `web/src/p2p`, `web/src/defis/visitors` | [visitors/README.md](web/src/defis/visitors/README.md), [p2p/README.md](web/src/p2p/README.md) |
| **BGH — Data Detective** | Le tableau Hall of Fame | Classement par votes contrôlé : votes sources, règle, rejeu d'un doublon, décision avec motif | `web/src/defis/halloffame`, `services/data-detective` | [halloffame/README.md](web/src/defis/halloffame/README.md), [data-detective/README.md](services/data-detective/README.md) |
| **curl-moi ça** | Le vieux terminal | `curl -sL <site>` : texte 80 colonnes, `/salles`, `/salle/<id>`, `/expo/<id>`, `curl -X POST …/api/rooms/<id>/light` | `server/src/terminal`, `web/src/defis/terminal` | — |
| **DocAgent** | Le bureau du conservateur | Analyse → correction → cohérence → résumé, diff avant acceptation, export Markdown/JSON, ajout au musée | `server/src/docagent`, `web/src/defis/docagent` | — |
| **To IA or not to BE** | La loge du gardien | Le gardien vous soupçonne d'être l'IA ; 5 à 8 réponses, puis verdict motivé | `server/src/guard`, `web/src/defis/guard` | — |

Le Compteur d'âmes (`case-soul-counter`) relie les deux défis du rôle F : la présence P2P du défi AXOPEN
est vérifiée par Data Detective, avec les mêmes garanties que le Hall of Fame.

## Architecture

```mermaid
flowchart LR
  NAV["Navigateur<br/>React + Vite"] <-->|"WebRTC : présence, votes, mur"| PAIR["Autres navigateurs"]
  NAV -.->|"signalisation"| NOSTR["4 relais Nostr publics"]
  NAV -->|"/api/* même origine"| W["Worker Cloudflare<br/>server/"]
  W --- KV[("KV MUSEUM_KV")]
  W -->|"IA"| GROQ["Groq"]
  NAV ==>|"clic explicite<br/>instantané pseudonymisé"| DD["Data Detective<br/>Node ≥ 22.5"]
```

Trois briques, trois périmètres :

| | Worker Cloudflare (`server/`) | P2P (`web/src/p2p`) | Data Detective (`services/data-detective`) |
|---|---|---|---|
| Fait | Sert le site et la version curl, `exhibits.json`, ajouts DocAgent, **salles allumées**, appels IA | Présence, votes signés, mur des souvenirs, chat | Preuve, rejeu, décisions avec motif |
| Ne fait pas | **Aucun relais** de votes, présence ou mur ; pas de WebSocket | Rien de central : pas de modération ni de sauvegarde | Ne voit jamais le flux P2P ; seulement un instantané `p1`, `p2`… sur clic |
| Stockage | KV + `exhibits.json` en lecture seule | IndexedDB du visiteur | SQLite WAL (`node:sqlite`) ou JSON |

Pourquoi le Worker garde ses routes : le contenu doit exister quand personne n'est connecté, curl ne parle pas
WebRTC, et la clé d'IA doit rester secrète. Tout le temps réel est en P2P. Data Detective reste un service Node
séparé parce qu'il a besoin de `node:sqlite` et d'un disque, ce que Cloudflare Workers n'a pas.

Détail complet (routes du Worker, 14 routes Data Detective, codes HTTP, en-têtes, exemples `curl` réels,
API P2P, canaux et relais) : **[documentation/MICROSERVICES_AND_ENDPOINTS.md](documentation/MICROSERVICES_AND_ENDPOINTS.md)**.

## Structure

```
musee-2046/
  web/                      ← front-end Vite + React + TypeScript + Tailwind v4
    public/data/exhibits.json   ← LE contenu du musée (salles + exposés)
    src/shared/             ← types, useMuseum(), client /api
    src/p2p/                ← couche P2P (Yjs, Trystero, Web Crypto, IndexedDB)
    src/defis/<id>/         ← un panneau par défi (musee, terminal, guard, docagent, halloffame, visitors)
  server/                   ← Worker Cloudflare (TypeScript, fetch handler, wrangler)
  services/data-detective/  ← microservice Data Detective (Node ≥ 22.5, zéro dépendance)
  documentation/            ← documentation technique
  scripts/                  ← deploy.ps1, smoke.ps1
```

## Installer et lancer en local

Prérequis : Node.js **≥ 22.5** (exigé par Data Detective pour `node:sqlite`), npm, un compte Cloudflare
pour le déploiement.

```sh
cd web && npm install
cd ../server && npm install
```

**1. Le site complet (site + API du Worker)**

```sh
cd web && npm run build          # produit web/dist, servi par le Worker
cd ../server && npm run dev      # wrangler dev → http://localhost:8787
```

Pour l'IA (gardien, DocAgent), créez `server/.dev.vars` (jamais commité) :

```sh
GROQ_API_KEY=…
```

`npm run dev` dans `web/` lance aussi Vite seul, pratique pour l'interface ; les appels `/api/*` demandent alors
le Worker.

**2. Le microservice Data Detective** (Hall of Fame et Compteur d'âmes)

```sh
cd services/data-detective
npm start                        # http://127.0.0.1:4000/api/v1
```

Puis, avant `npm run build` dans `web/`, créez `web/.env.local` :

```sh
VITE_DETECTIVE_URL=http://127.0.0.1:4000
```

Sans cette variable, les deux panneaux restent en mode local : contrôle calculé dans le navigateur,
décision gardée sur l'appareil.

**3. Le P2P** : rien à configurer. Il démarre dans un contexte sécurisé (`https://` ou `localhost`).
Pour le voir, ouvrez le site dans deux onglets, ou deux navigateurs.

## Tests et vérifications

```sh
# Worker
cd server && npm run lint && npm run typecheck && npm run test

# Front-end (dont P2P, Hall of Fame, mur des visiteurs)
cd web && npm run lint && npm run test && npm run build

# Data Detective
cd services/data-detective && npm test
```

## Déployer

Le Worker sert le site (`web/dist`) et l'API, sur Cloudflare Workers Free.

```powershell
npx wrangler secret put GROQ_API_KEY     # une fois, depuis server/
./scripts/deploy.ps1                      # build web/ puis wrangler deploy
./scripts/smoke.ps1                       # contrôles curl + navigateur sur l'URL publique
```

Data Detective ne se déploie **pas** sur Cloudflare (il a besoin de `node:sqlite`) : lancez-le sur un hôte Node
≥ 22.5 en HTTPS, avec `HOST=0.0.0.0`, `CORS_ORIGIN=https://musee-2046.quitaquota.workers.dev` et un `DATA_PATH`
persistant, puis construisez le site avec `VITE_DETECTIVE_URL` pointant vers lui. Voir
[services/data-detective/README.md](services/data-detective/README.md).

## Documentation

| Document | Contenu |
|---|---|
| [documentation/MICROSERVICES_AND_ENDPOINTS.md](documentation/MICROSERVICES_AND_ENDPOINTS.md) | Architecture, routes du Worker, 14 routes Data Detective, API P2P, comparaison |
| [services/data-detective/README.md](services/data-detective/README.md) | Démarrage, variables d'environnement, CORS, garanties |
| [web/src/p2p/README.md](web/src/p2p/README.md) | Frontière P2P, cryptographie, confidentialité, limites WebRTC |
| [web/src/defis/visitors/README.md](web/src/defis/visitors/README.md) | Défi AXOPEN + Compteur d'âmes, parcours jury 90 s |
| [web/src/defis/halloffame/README.md](web/src/defis/halloffame/README.md) | Défi Data Detective : classement, votes P2P signés, pseudonymisation |
| `TEAM.md` | Guide d'équipe, contrats, ordre de construction |
