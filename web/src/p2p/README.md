# `web/src/p2p` — présence, planètes et mur pair-à-pair

Bibliothèque navigateur qui fait vivre le hall du système solaire **sans
serveur applicatif** : chaque visiteur annonce sa planète par une signature
locale, les pairs se trouvent via des relais Nostr publics puis échangent en
WebRTC, et le mur des visiteurs est un document Yjs (CRDT) persisté dans
IndexedDB. La vérification Data Detective des doublons de planètes est
**optionnelle** et ne part que sur clic explicite.

Vue d'ensemble, diagramme et contrat HTTP :
[`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../../documentation/MICROSERVICES_AND_ENDPOINTS.md).

## Frontière du module

**Importez uniquement depuis `web/src/p2p/index.ts`.** Les autres fichiers sont
internes et peuvent changer.

| Fichier | Responsabilité |
| --- | --- |
| `index.ts` | API publique (seul point d'import). |
| `identity.ts` | Paire de clés WebCrypto non exportable, stockée dans IndexedDB. |
| `signing.ts`, `canonical.ts` | Octets canoniques et signature/vérification. |
| `presence.ts` | Présence éphémère signée (`openPresence`). |
| `planets.ts` | Catalogue, choix de la planète, instantané, vérification locale. |
| `planetDetective.ts` | Appels Data Detective (revues, décisions) et repli local. |
| `room.ts` | Salle Trystero + document Yjs + `y-indexeddb`, synchronisation et limites. |
| `wall.ts` | Mur des souvenirs et chat signés (`openWall`). |
| `validation.ts`, `rate.ts` | Validation stricte des messages reçus, fenêtres de débit. |
| `support.ts` | `isP2PSupported()` : contexte sécurisé + IndexedDB + WebRTC + WebCrypto. |
| `fading.ts` | Estompage des vieux souvenirs (constante de temps 30 jours) sans les supprimer ; `restoreMemory` les ravive. |

Consommateurs (2026-12-04) : `web/src/shared/museum.tsx` ouvre la présence
et alimente le store `web/src/shared/solarPresence.ts` (planètes en orbite,
notifications d'arrivée et de départ, rejeu de doublon), lu par
`web/src/hall3d/scene/SolarSystem.tsx`. `web/src/hall/PlanetDetectivePanel.tsx`
(monté par `App.tsx`) appelle les fonctions Data Detective.
`web/src/defis/visitors/Panel.tsx` ouvre le mur et exporte les données locales
en JSON.

## Réseau

| Paramètre | Valeur |
| --- | --- |
| Bibliothèque | Trystero `^0.21.8` (signalisation Nostr) |
| `appId` du mur | `ndi2026-musee-2046` |
| `appId` de la présence | `ndi2026-musee-2046-presence` (le suffixe sépare les deux réseaux) |
| Salle de présence | `hall` |
| Actions | `presence-v1` (présence), `yjs-upd-v2` (mur) — Trystero limite un nom d'action à 12 octets |
| Relais par défaut | `wss://relay.primal.net`, `wss://nostr.data.haus`, `wss://relay.momostr.pink`, `wss://nostr.bitcoiner.social` |

Les relais ne transportent que la **découverte** (offres et réponses WebRTC).
`relayUrls` accepte de 1 à 8 URL `wss://` pour les remplacer, `rtcConfig`
permet de fournir ses propres serveurs STUN/TURN.

## API

### Présence

```ts
import { isP2PSupported, loadOrCreateIdentity, openPresence,
         resolveVisitorPlanetName } from '../p2p';

if (isP2PSupported()) {
  const identity = await loadOrCreateIdentity(); // magasin IndexedDB par défaut
  const presence = await openPresence({ identity, planetName: resolveVisitorPlanetName() });
  const stop = presence.subscribe(({ sessions, count, state }) => { /* … */ });
  // à la sortie de la page :
  stop();
  await presence.close();
}
```

- `PresenceView` : `sessions` (cet onglet inclus, plus ancien d'abord),
  `count` (brut, doublons compris), `state` ∈ `searching` | `connected` |
  `offline` | `closed`.
- `PresenceSession` : `sessionId` (identifiant de transport, change à chaque
  chargement), `participantHash` (SHA-256 de la clé publique : une valeur par
  profil de navigateur), `joinedAt` (déclaré par le pair), `planetName?`
  (signé), `self`.
- Plusieurs `openPresence` du même `appId` partagent une seule session ;
  `close()` ne quitte la salle qu'au dernier handle.
- Rien n'est persisté : une session disparaît avec son onglet.
- Garde-fous : 5 annonces par pair par fenêtre de 10 s, 500 sessions au
  maximum, annonce renvoyée jusqu'à 3 fois (toutes les 5 s).

### Planètes

| Fonction | Rôle |
| --- | --- |
| `PLANET_CATALOG` | 16 mondes : Europa, Titan, Enceladus, Ganymède, Callisto, Io, Triton, Charon, Cérès, Éris, Sedna, Phobos, Kepler-442b, Proxima b, TRAPPIST-1e, Gliese 667Cc. Distincts des huit planètes du système (mercure … neptune). |
| `resolveVisitorPlanetName(search?, store?)` | `?planet=` valide d'abord, puis `sessionStorage['musee-2046-planet-name']`, sinon tirage WebCrypto dans le catalogue. Un nom du catalogue est remis à sa graphie (`europa` → `Europa`). |
| `isValidPlanetName(name)` | 2 à 32 caractères : lettres, chiffres, espace, `'`, `-` ; commence et finit par une lettre ou un chiffre. |
| `getPlanetAppearance(name)` | Apparence du catalogue, ou dérivée du nom (FNV-1a) pour qu'une planète libre ait le même rendu chez tous. |
| `toPlanetSessions(sessions)` | Garde les sessions qui ont annoncé une planète. |
| `buildPlanetSnapshot(sessions)` | Fiches `{ recordId: "planete-a", planetName, value: 1, gallery: "solar-system" }`, ordre `joinedAt` puis `sessionId`. |
| `checkPlanetDuplicates(records)` | Même règle que le moteur : la première fiche d'un nom est gardée, les suivantes sont des doublons. Unité `planètes`. |
| `withReplayedPlanetDuplicate(sessions)` | Démo : copie locale (`rejeu-<sessionId>`, `simulated: true`) de la planète de l'onglet. Jamais diffusée. |
| `planetSnapshotHash(records)` | Empreinte **locale** SHA-256 ; ce n'est pas le `proofHash` du service. |

### Data Detective (optionnel)

| Fonction | Requête |
| --- | --- |
| `verifyPlanetDuplicates(records, { serviceUrl?, timeoutMs?, fetcher?, store? })` | `POST /api/v1/reviews` avec `caseId: "case-planet-duplicates"`, `ruleType: "sum_deduplicate"`, `config.uniqueKeyFields: ["planetName"]`, `unit: "planètes"`. |
| `submitPlanetDecision(verdict, { choice, reason?, author?, baseDecisionId? }, options)` | `POST /api/v1/reviews/:reviewId/decisions` + `Idempotency-Key: planets-<fnv1a64>-<fnv1a64>`. |
| `fetchPlanetReview(reviewId, options)` | `GET /api/v1/reviews/:reviewId` |
| `fetchLatestPlanetReview(options)` | `GET /api/v1/cases/case-planet-duplicates/reviews/latest` |
| `loadLastPlanetReviewId` / `saveLastPlanetReviewId` | `localStorage['musee-2046-planet-review']` |
| `loadPlanetDecision` / `savePlanetDecision` | `localStorage['musee-2046-planet-decision']` |

Comportement :

- Sans `serviceUrl`, ou avec un instantané vide, rien n'est envoyé : verdict
  `source: "local"`.
- `serviceUrl` doit être `https:`, ou `http:` sur `localhost` / `127.0.0.1`.
- Délai par défaut : 4 s. Sur panne, délai dépassé, `404`, `405` ou `501`, le
  verdict est local avec un `fallbackReason` en français.
- `400`, `413`, `415`, `422` lèvent `PlanetCheckError` (message affichable).
- Une décision est **toujours** recopiée sur l'appareil ; `persisted` vaut
  `service` si le service l'a enregistrée, sinon `local`. Un motif est
  obligatoire pour signaler (`flagged`), facultatif pour accepter (le client
  envoie alors « Correction acceptée : doublon de nom de planète exclu. »).
- `409` lève `PlanetCheckError` (décision en conflit).
- Les textes renvoyés par le service sont rendus **comme du texte**, jamais
  comme du HTML.

### Mur des visiteurs

```ts
const wall = await openWall('hall-2046', { identity });
await wall.ready;                // IndexedDB a répondu (n'attend jamais de pair)
wall.subscribe(({ memories, chat, rejectedRecords, connection }) => { /* … */ });
await wall.addMemory('Souvenir de visite');
await wall.sendChat('Bonjour !');
await wall.close();
```

- `roomId` : 1 à 64 caractères `[a-zA-Z0-9_-]`. Document Yjs persisté dans
  `musee-2046-room-v1-<roomId>` (IndexedDB) ; sans IndexedDB, mode `memory`.
- Texte : 1 à 280 caractères ; historique de chat : 500 messages ; document
  limité à 1 Mio (une synchronisation complète tient dans une trame).
- Chaque souvenir et message est signé ; un enregistrement invalide est ignoré
  et compté dans `rejectedRecords`.

## Signatures

`identity.ts` génère une paire **Ed25519** (WebCrypto) et se replie sur
**ECDSA P-256** (SHA-256) quand Ed25519 n'est pas disponible. La clé privée est
un `CryptoKey` **non exportable**, stocké dans IndexedDB
(`musee-2046-identity`, magasin `keys`). La clé publique circule sous la forme
`<algorithme>:<base64url>`.

Une annonce de présence signe les octets canoniques de :

```text
["musee-2046-presence-v1", appId, sessionId, publicKey, joinedAt, planetName]
```

- `sessionId` est l'identifiant de transport **de l'émetteur**, et le
  récepteur vérifie avec l'identifiant du pair qui lui a réellement envoyé le
  message : une annonce rejouée depuis une autre connexion échoue.
- `appId` lie la signature au réseau du musée.
- `planetName` est signé : personne ne peut changer la planète d'un autre
  visiteur en transit.
- Les souvenirs et le chat utilisent leurs propres domaines
  (`musee-2046-memory-v1`, `musee-2046-chat-v1`).

## Réparation sans prétendre à un quorum

Le protocole du mur n'a ni suppression ni modification. Un CRDT ne peut pas
interdire à un pair de le faire quand même ; chaque réplique qui a vu un
souvenir **vérifié** le réécrit donc s'il disparaît ou change, et la date
`lastTouched` la plus récente l'emporte (un pair ne peut pas « vieillir » un
souvenir pour le cacher).

Ce que cette réparation **ne** garantit **pas** : il n'y a ni vote, ni
quorum, ni consensus. Si aucune réplique en ligne n'a vu un souvenir, il ne
revient pas. La bibliothèque n'affiche jamais « N pairs confirment » : chaque
navigateur ne parle que de ce qu'il a vérifié lui-même. Voir
`wall-safety.test.ts` (« restores a memory that a peer deletes or
overwrites », « does not let a peer age a memory out of sight ») et
`sync-recovery.test.ts`.

## Confidentialité : liste blanche de 4 champs

Vers Data Detective ne partent que `recordId`, `planetName`, `value`,
`gallery`, et seulement sur clic du visiteur :

1. `buildPlanetSnapshot` remplace l'identifiant de transport par une étiquette
   d'instantané (`planete-a`, `planete-b`…).
2. `assertWhitelisted` refuse tout instantané dont une fiche n'a pas
   exactement la forme attendue (`planete-[a-z]+`, nom valide, `value === 1`,
   `gallery === "solar-system"`).
3. `whitelisted` reconstruit chaque fiche champ par champ : même un objet
   enrichi par erreur ne peut rien emporter d'autre.

Ne partent **jamais** : `sessionId`, `participantHash`, clé publique,
signature, `joinedAt`, adresse IP connue des pairs, contenu du mur.

## Limites (NAT, TURN, confiance)

- **NAT** : seuls les serveurs STUN par défaut de Trystero sont utilisés,
  **aucun TURN**. Derrière un NAT symétrique ou un pare-feu d'entreprise, deux
  visiteurs peuvent ne jamais se connecter. La présence reste alors
  `searching` et le musée reste utilisable. Pour un réseau d'événement,
  fournissez un TURN via `rtcConfig`.
- **Relais publics** : ils peuvent tomber ou filtrer. Ils voient un sujet dérivé de
  l'`appId` et de la salle, et les offres WebRTC, pas le contenu des messages
  (qui passent ensuite en direct entre pairs). Remplaçables par
  `relayUrls`.
- **Adresses IP** : WebRTC révèle l'adresse IP aux pairs directs. C'est le prix
  d'un échange sans serveur.
- **Identité** : une signature prouve qu'un message vient de la même clé, pas
  d'une personne. Un profil de navigateur = une clé ; deux onglets du même
  profil ont le même `participantHash`.
- **Collisions de noms** : sans autorité centrale, rien n'empêche deux
  visiteurs de choisir `Europa`. Le module **détecte** la collision
  (`checkPlanetDuplicates`, Data Detective) sans **l'interdire**.
- **`joinedAt`** est déclaré par le pair : il sert à ordonner, pas à prouver.
- **Navigateurs** : contexte sécurisé obligatoire (HTTPS ou `localhost`).

## Tests

```bash
cd web
npx vitest run src/p2p     # 12 fichiers, 163 tests (vérifié le 2026-12-04)
npm test                   # toute la suite web
```

Les tests utilisent un transport en boucle locale (`test/loopback.ts`), sans
réseau.
