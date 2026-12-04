# `web/src/p2p` — couche P2P de Musée 2046

Présence, votes signés et mur des souvenirs **de navigateur à navigateur**, sans serveur à nous
(défi AXOPEN « Débranchez le serveur ! »). Yjs pour les données partagées, Trystero (WebRTC) pour le
transport, Web Crypto pour les signatures, IndexedDB pour la persistance locale.

Catalogue complet (API, stockage, canaux, relais) et architecture globale :
[`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../../documentation/MICROSERVICES_AND_ENDPOINTS.md#4-librairie-p2p-websrcp2p).

## 1. La frontière : `index.ts`

L'interface n'importe **que** `web/src/p2p/index.ts` (ou `../p2p` en import dynamique, comme
`useMuseum()`, pour garder Yjs et Trystero hors du premier bundle). Les objets Yjs bruts restent dans
`room.ts`, `wall.ts` et `votes.ts` : tout ce qui sort est soit un état local, soit un enregistrement qui a
passé le contrôle de schéma **et** de signature.

| Besoin | Fonction |
|---|---|
| Identité de l'appareil | `loadOrCreateIdentity()` |
| Qui est dans le hall | `openPresence({ identity })` → `getView()` / `subscribe()` / `close()` |
| Votes du Hall of Fame | `openVotes({ identity, exhibitIds? })` → `castVote(exhibitId)` |
| Mur des souvenirs | `openWall(roomId, { identity })` → `addMemory`, `restoreMemory`, `sendChat` |
| Compteur d'âmes | `buildSoulSnapshot` → `checkSouls` / `verifySouls` → `submitSoulDecision` |
| Relire une vérification | `fetchSoulReview(reviewId)`, `fetchLatestSoulReview()` |
| Instantané de classement | `pseudonymizeVotes(votes)`, `toRankingSnapshot(view, items)` |
| Support du navigateur | `isP2PSupported()` |

Règles du contrat :

- `ready` se résout quand le stockage local a répondu (ou après 3 s). Il **n'attend jamais** les pairs.
- `subscribe(listener)` appelle tout de suite le listener avec la vue actuelle ; une erreur dans un
  listener n'arrête pas la synchronisation.
- Les erreurs destinées à l'utilisateur (`WallError`, `VotesError`, `SoulCheckError`) ont un message en
  français, affichable tel quel.
- Plusieurs `open*` sur la même salle partagent une connexion ; seul le dernier `close()` quitte la salle.

## 2. Sécurité cryptographique

### Identité

- Une paire de clés par profil de navigateur, générée avec Web Crypto : **Ed25519**, ou **ECDSA P-256**
  (SHA-256) si Ed25519 n'est pas disponible.
- La clé privée est une `CryptoKey` **non extractible** (`extractable: false`), stockée dans IndexedDB
  (`musee-2046-identity`). Elle n'est jamais exportée, envoyée ni journalisée.
- Clé publique au format `<algorithme>:<base64url>` (`ed25519:…` ou `p256:…`) : c'est `authorKey` dans
  les enregistrements.
- Deux onglets qui créent une identité en même temps : le second relit celle du premier.
  Stockage bloqué : identité `ephemeral` (valable jusqu'à la fermeture de la page).

### Octets canoniques

Chaque signature porte sur un tableau JSON qui commence par un **domaine**, pour qu'une signature ne
puisse pas être réutilisée dans un autre contexte :

| Enregistrement | Octets signés |
|---|---|
| Vote | `["musee-2046-vote-v1", voteId, roomId, exhibitId, at]` (`canonicalVoteBytes`) |
| Souvenir, message | `canonicalMemoryBytes`, `canonicalChatBytes` (`canonical.ts`) |
| Annonce de présence | `canonicalPresenceBytes({ appId, sessionId, publicKey, joinedAt })` |

Une annonce de présence est liée à l'`appId` et à l'identifiant de transport de la session : la rejouer
sous une autre session échoue.

### Contrôle à la réception

- **Schéma strict** : un champ en trop ou manquant rejette l'enregistrement (il n'est pas nettoyé).
  Tailles bornées (`LIMITS` : 280 caractères de texte, 64 pour un id, 200 pour une clé, 128 pour une
  signature). Horodatage refusé s'il est plus de 24 h dans le futur.
- **Signature vérifiée** avant tout affichage ; le résultat est mis en cache par empreinte.
  Les rejets sont comptés (`rejectedRecords`) et visibles.
- **Votes** : `exhibitId` doit faire partie des pièces connues quand `exhibitIds` est fourni.

### Réparation (pas de quorum)

Il n'y a **pas de quorum** ni d'autorité : chaque pair vérifie seul chaque signature. Pour résister à un
pair qui efface ou écrase des données dans le document Yjs partagé :

- votes et souvenirs sont **immuables** : toute réplique qui a déjà vu un enregistrement vérifié le
  réécrit (`repair`) s'il disparaît ou change ;
- un message abandonné (limite de débit, trame trop grosse) laisse un trou ; le pair redemande l'écart
  par une synchronisation (`SYNC_REQUEST` / `SYNC_REPLY`, 3 essais, 15 s d'attente, nouvel essai après 5 s) ;
- seules les réponses de synchronisation **demandées** sont acceptées.

### Limites de débit

| Où | Limite |
|---|---|
| Par pair entrant | 40 messages et 256 Kio par 10 s |
| Par salle | 120 messages et 512 Kio par 10 s |
| Réponses de synchronisation | 5 par pair et par 10 s |
| Trame | 1 Mio maximum ; mise à jour en direct ≤ 64 Kio ; document ≤ 1 Mio − 1 Kio |
| Écritures locales | 20 votes/min ; 10 souvenirs ou messages/min |
| Annonces de présence | 5 par 10 s et par pair ; 500 sessions maximum |

## 3. Confidentialité des instantanés envoyés à Data Detective

Rien ne part vers le microservice Data Detective sans **clic explicite**. Quand le visiteur vérifie :

**Compteur d'âmes** (`verifySouls`) :

1. `buildSoulSnapshot(sessions)` fige les sessions dans l'ordre d'arrivée. Chaque fiche ne garde que
   `recordId` (`sess-a`, `sess-b`, …), `participantHash` (`p1`, `p2`, … **par instantané**, jamais le
   SHA-256), `value: 1` et `gallery: "hall"`.
2. `assertPseudonymous` refuse tout ce qui ne respecte pas `^sess-[a-z]+$` / `^p[1-9]\d*$`.
3. `whitelisted` reconstruit chaque fiche champ par champ : aucun autre champ ne peut partir.
4. Requête `fetch` avec `credentials: "omit"`, `referrerPolicy: "no-referrer"`, `cache: "no-store"`,
   `redirect: "error"`, délai 4 s. URL `https://`, ou `http://` uniquement sur `localhost` / `127.0.0.1`.
5. La réponse n'est acceptée que si elle décrit **exactement** l'instantané envoyé et concorde avec le
   calcul local (`reviewId = rev_` + 32 hex du `proofHash`, mêmes valeurs, mêmes doublons). Sinon, ou si le
   service est absent (`404`, `405`, `501`, réseau), le contrôle se fait en local (`source: "local"`).

**Hall of Fame** (`toRankingSnapshot` → `pseudonymizeVotes`) : les clés publiques sont remplacées par
`p1`, `p2`, … dans l'ordre du premier vote (`at`, puis `voteId`). Le résultat ne dépend que de l'ensemble
des votes : deux navigateurs qui ont les mêmes votes construisent le même instantané, donc le même
`proofHash`. Seuls `voteId`, `exhibitId`, `peerId`, `at` partent.

Un `p1` d'un instantané ne permet pas de retrouver la personne dans un autre instantané : le numéro dépend
de l'ordre d'arrivée dans **cet** instantané.

## 4. Limites réseau WebRTC

- **Signalisation** : 4 relais Nostr publics (`wss://relay.primal.net`, `wss://nostr.data.haus`,
  `wss://relay.momostr.pink`, `wss://nostr.bitcoiner.social`). Ils voient les offres de connexion et
  les adresses IP, pas les données. S'ils sont tous injoignables, la salle passe en `offline` ou
  `no-peers` et le musée continue en local.
- **Pas de serveur TURN** : derrière un NAT symétrique ou un pare-feu d'entreprise, deux pairs peuvent ne
  jamais se joindre. Un serveur TURN se branche avec `rtcConfig`.
- **Adresse IP** : WebRTC révèle l'IP du visiteur aux pairs et aux relais (comme tout pair-à-pair direct).
- **Personne en ligne, pas de données** : un nouveau venu ne reçoit l'historique que d'un pair connecté.
  Sinon il ne voit que son IndexedDB local.
- **Taille** : un document de salle reste sous 1 Mio pour tenir dans une seule réponse de synchronisation.
  Au-delà, les nouveaux votes sont refusés (« Le vote est plein pour cette salle. »).
- **Contexte sécurisé obligatoire** : HTTPS (ou `localhost`), IndexedDB, `RTCPeerConnection` et
  `crypto.subtle` (`isP2PSupported()`). Sinon, `useMuseum()` garde des votes locaux et une liste de pairs vide.

## 5. Tests

```sh
cd web
npx vitest run src/p2p
```

16 fichiers de test pour la couche P2P et le Hall of Fame (`npx vitest run src/p2p src/defis/halloffame`) :
signatures, validation, présence, âmes, votes, mur, réparation, reprise de synchronisation, client
Data Detective. `test/loopback.ts` simule un réseau de pairs en mémoire (aucun relais contacté).
