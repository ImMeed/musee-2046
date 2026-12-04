# Le mur des visiteurs — défi AXOPEN « Débranchez le serveur ! » + audit BGH

Ce dossier porte le panneau « Le mur des visiteurs » du hall (`Panel.tsx`,
entrée `visitors` de `web/src/defis/registry.ts`). La logique vit dans
[`web/src/p2p`](../../p2p/README.md) ; ce document en donne la **preuve** pour
le jury :

1. [Défi AXOPEN : les trois piliers](#défi-axopen--les-trois-piliers)
2. [Défi BGH : audit des doublons de planètes](#défi-bgh--audit-des-doublons-de-planètes)
3. [Démo jury en 60 secondes](#démo-jury-en-60-secondes)
4. [Limites assumées](#limites-assumées)

> **État au 2026-12-04.** La présence est ouverte par
> `web/src/shared/museum.tsx` ; les planètes des visiteurs sont dessinées par
> `SolarSystem.tsx` via le store `web/src/shared/solarPresence.ts`.
> `web/src/App.tsx` monte `SolarHud` (sur `/`), `SolarNotifications` et
> `PlanetDetectivePanel`. `Panel.tsx` ouvre le mur (`openWall`) dans six salles
> (`accueil`, `sante`, `espace`, `numerique`, `climat`, `societe`), propose
> « Ouvrir le contrôle planètes (Data Detective) » et « Exporter mes données
> locales (JSON) ». La [variante curl](#variante-sans-interface--curl) prouve
> la partie Data Detective sans interface.

---

## Défi AXOPEN : les trois piliers

### Pilier 1 — Temps et code économisés

Ce qu'une architecture classique demanderait pour la même fonction (présence
en direct + mur partagé persistant) :

| Brique | Pile classique REST + WebSocket + base | Musée 2046 |
| --- | --- | --- |
| Serveur temps réel | Serveur WebSocket, salles, reconnexion, montée en charge | **Aucun** : WebRTC entre navigateurs, découverte par relais Nostr publics |
| API du mur | Routes REST (lire, écrire, paginer), validation | **Aucune** : document Yjs partagé |
| Base de données | Schéma, migrations, sauvegardes | **Aucune** : IndexedDB de chaque visiteur |
| Authentification | Comptes, sessions, jetons | Clé WebCrypto locale et signatures |
| Résolution de conflits | Verrous ou « dernier écrit gagne » côté serveur | CRDT Yjs (fusion sans conflit) |
| Exploitation | Hébergement, supervision, astreinte | Rien à exploiter pour le P2P |

Chiffres **mesurés** dans le dépôt :

- Routes P2P dans le Worker `server/src/index.ts` : **0**.
- Bibliothèque `web/src/p2p` : environ **2 900 lignes** de TypeScript hors
  tests, 163 tests.

**Estimation** (non mesurée, à lire comme un ordre de grandeur) : la partie
serveur équivalente d'une pile classique — serveur WebSocket avec salles et
présence, routes REST du mur, schéma et migrations, authentification,
limitation de débit — représente typiquement **1 000 à 1 500 lignes** de code
serveur, plus la configuration d'hébergement, soit **2 à 4 jours** de travail
pour une équipe de hackathon. Le code client ne disparaît pas : il se déplace
dans le navigateur. Le gain réel est l'absence de serveur à écrire, déployer,
sécuriser et surveiller.

### Pilier 2 — Environ 0 € d'infrastructure en plus

| Poste | Coût |
| --- | --- |
| Site, catalogue, IA | Cloudflare Workers **Free** (déjà utilisé par le musée) + clé Groq |
| Présence et mur P2P | **0 €** : signalisation sur 4 relais Nostr publics, données en direct entre navigateurs |
| Stockage du mur | **0 €** : IndexedDB des visiteurs |
| Data Detective | Optionnel ; 0 € en local. Hébergé publiquement, c'est un petit processus Node (≥ 22.5) à payer selon l'hébergeur choisi. |

Le P2P n'ajoute **aucune** requête au Worker : sa charge et son quota gratuit
ne dépendent pas du nombre de visiteurs connectés au hall.

### Pilier 3 — Souveraineté du visiteur

- **Ses clés** : la clé privée est un `CryptoKey` non exportable dans son
  IndexedDB (`musee-2046-identity`). Elle ne quitte jamais l'appareil.
- **Ses données** : le mur vit dans `musee-2046-room-v1-<roomId>` chez lui ; sa
  planète dans `sessionStorage` (`musee-2046-planet-name`) ; sa décision et sa
  dernière revue dans `localStorage` (`musee-2046-planet-decision`,
  `musee-2046-planet-review`).
- **Consentement explicite** : rien ne part vers Data Detective sans clic, et
  seulement 4 champs par planète (`recordId`, `planetName`, `value`,
  `gallery`).
- **Export JSON** : le bouton « Exporter mes données locales (JSON) » du
  panneau télécharge `musee-2046-mes-donnees.json` (format
  `musee-2046-mes-donnees-v1`) : nom de planète, algorithme et clé
  **publique**, ses propres souvenirs et messages de la salle ouverte, sa
  décision planète et son dernier `reviewId`. La clé privée n'est **pas**
  exportée. Côté service, `GET /api/v1/reviews/:reviewId` renvoie
  l'instantané, le résultat et toutes les décisions en JSON.
- **Droit à l'oubli** : vider les données du site efface tout ; aucune copie ne
  reste sur un serveur du musée (sauf les revues que le visiteur a lui-même
  envoyées à Data Detective).

---

## Défi BGH : audit des doublons de planètes

**L'indicateur** : « nombre de planètes de visiteurs dans le hall ». Chaque
visiteur annonce une planète ; sans autorité centrale, deux visiteurs peuvent
annoncer `Europa`. Le compteur brut compte alors deux planètes pour un seul
nom.

**La règle** : `sum_deduplicate` avec `uniqueKeyFields: ["planetName"]` — la
première fiche d'un nom est gardée, les suivantes sont exclues du résultat
corrigé. La source (les sessions) n'est jamais modifiée
(`sourceDataPreserved: true`).

**Le parcours** :

1. `buildPlanetSnapshot` fige les sessions en fiches `planete-a`, `planete-b`…
2. Clic « vérifier » → `verifyPlanetDuplicates` → `POST /api/v1/reviews`
   (`case-planet-duplicates`), ou vérification locale si le service manque.
3. Le visiteur **accepte** la correction ou **signale** l'anomalie avec un
   motif → `submitPlanetDecision` → `POST /api/v1/reviews/:reviewId/decisions`.
4. N'importe qui peut relire et **revérifier** : `GET /api/v1/reviews/:reviewId`
   recalcule le `proofHash` à partir de l'instantané stocké.

**Résultat de référence** (épinglé dans les tests, reproduit par `curl`) :
Europa, Titan, Europa, Ganymède → **4 → 3 planètes, −25 %**, `proofHash`
`9143e393a841ca74486da04edfa6a8bc2ef26a31283e8ecf075d40ea21280167`.

Détails et autres dossiers (`case-soul-counter`, `case-hof-ranking`) :
[`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../../../documentation/MICROSERVICES_AND_ENDPOINTS.md#7-empreintes-de-référence).

---

## Démo jury en 60 secondes

### Préparation (avant le passage)

```bash
# Terminal 1 — Data Detective (optionnel)
cd services/data-detective && npm start            # http://127.0.0.1:4000

# Terminal 2 — le musée
cd web && cp .env.example .env.local                # VITE_DETECTIVE_URL=http://127.0.0.1:4000
npm run dev                                         # http://localhost:5173
```

`VITE_DETECTIVE_URL` (documentée dans `web/.env.example`) est lue par
`PlanetDetectivePanel.tsx`. Vide ou absente, la vérification reste locale.

Le P2P exige un contexte sécurisé : `localhost` convient, sinon HTTPS. Les
relais Nostr demandent un accès Internet.

### A. Un seul navigateur : rejeu et départ (≈ 30 s)

| Temps | Action | Ce que le jury voit |
| --- | --- | --- |
| 0–5 s | Ouvrir `http://localhost:5173/?planet=Europa` | Europa en orbite ; notification `.glass` « Arrivée · Système solaire — Europa a rejoint le système solaire (vous) ». |
| 5–8 s | Bouton **Contrôler** du HUD « Système solaire · visiteurs » | Le panneau Data Detective des planètes s'ouvre : règle de comptage et tableau `recordId` / `planetName` / heure. |
| 8–12 s | **Rejouer un doublon de planète** (`withReplayedPlanetDuplicate`) | Une seconde Europa « (simulée) (doublon) », notification avec le badge **Doublon**. Rien n'est diffusé. |
| 12–22 s | **Vérifier les planètes** | 2 → 1 planète (−50 %), `planete-b` duplique `planete-a`, `proofHash` (bouton **Copier**) et `reviewId`. Service arrêté : même résultat, mention « Service injoignable : vérification locale. ». |
| 22–27 s | **Accepter la correction** | Doublon marqué corrigé ; décision enregistrée par le service (`persisted: "service"`) et recopiée en `localStorage`. |
| 27–30 s | **Simuler un départ** | Notification `.glass` « Départ · Système solaire · simulation » ; il ne reste qu'une Europa. |

### B. Deux onglets : collision réelle (≈ 30 s)

| Temps | Action | Ce que le jury voit |
| --- | --- | --- |
| 30–38 s | Ouvrir un 2ᵉ onglet (de préférence une fenêtre privée, pour une autre clé) sur `http://localhost:5173/?planet=Europa` | Dans chaque onglet, notification d'arrivée de l'autre Europa, marquée doublon. |
| 38–48 s | Vérifier dans l'un des onglets | Instantané de **vraies** sessions P2P : 2 → 1, même règle, même forme de preuve. |
| 48–55 s | **Laisser signalé** avec un motif (« Deux visiteurs ont choisi Europa. ») | Décision `flagged` dans le journal du service. |
| 55–60 s | Fermer le 2ᵉ onglet | Notification de départ ; plus de doublon. |

Pendant la démo, l'onglet **Réseau** des outils de développement ne montre
**aucune** requête vers le Worker pour la présence : seulement des WebSockets
vers les relais `wss://…` et, au clic, un `POST /api/v1/reviews` de 4 champs
par fiche.

### Variante sans interface : curl

```bash
curl -s -i -X POST http://127.0.0.1:4000/api/v1/reviews \
  -H "Content-Type: application/json" --data-binary @planet.json
```

Corps complet et suite du parcours :
[`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../../../documentation/MICROSERVICES_AND_ENDPOINTS.md#6-exemples-curl-vérifiés).

---

## Limites assumées

- **Collisions de noms sans autorité centrale.** Rien n'empêche deux visiteurs
  de prendre le même nom : c'est le prix de l'absence de serveur. Le musée
  **détecte et documente** la collision (local ou Data Detective) au lieu de
  l'interdire. Le premier arrivé (`joinedAt`, déclaré par le pair) garde la
  fiche de référence.
- **NAT et pare-feu.** Pas de serveur TURN : certains réseaux empêchent la
  connexion directe. Le musée reste utilisable, la présence reste « en
  recherche ».
- **Relais publics.** La découverte dépend de 4 relais Nostr tiers,
  remplaçables par configuration.
- **Adresse IP.** WebRTC expose l'adresse IP aux pairs directs.
- **Pas de quorum.** Le mur se répare à partir de ce que chaque navigateur a
  vérifié ; un souvenir que personne en ligne n'a vu peut disparaître.
- **Identité ≠ personne.** Une clé correspond à un profil de navigateur.
- **Export partiel.** L'export ne couvre que la salle du mur ouverte au moment
  du clic, et seulement les écrits du visiteur.
