# Le P2P du Musée 2046 : pourquoi c'est le bon choix

> **En une phrase :** les souvenirs et le chat des visiteurs voyagent directement de navigateur à navigateur, sont signés et vérifiés, et restent disponibles même hors ligne. Aucun serveur du projet ne les transporte ni ne les stocke.

L'implémentation se trouve dans `web/src/p2p/`. Son point d'entrée public est `web/src/p2p/index.ts`.

---

## 1. Le pitch en 30 secondes

Un musée de 2046 où les visiteurs laissent des traces : un **Mur des souvenirs**, un **chat** et une **présence** dans le hall.

L'approche habituelle consiste à ajouter un serveur et une base de données, puis à tout centraliser. Nous avons fait l'inverse :

| Question du jury | Notre réponse |
| --- | --- |
| Où sont stockés les souvenirs ? | Sur l'appareil de chaque visiteur (IndexedDB), puis répliqués entre pairs. |
| Qui peut lire ou modifier le mur côté serveur ? | Aucun serveur du projet : le contenu ne passe pas par notre Worker. |
| Que se passe-t-il sans réseau ? | Le musée reste utilisable et le mur local s'affiche immédiatement. |
| Comment éviter les faux messages ? | Chaque message est signé (Ed25519, ou ECDSA P-256 en secours) et vérifié avant affichage. |
| Que se passe-t-il si un pair triche ? | Validation stricte, tailles bornées, débit limité ; les entrées invalides sont écartées. |

---

## 2. L'esprit du défi : chaque brique justifie son rôle

Le défi demande de justifier le rôle de chaque composant. Pour nous, **l'esprit compte plus que la lettre** : un composant n'a sa place que s'il apporte quelque chose au visiteur. Voici le rôle de chaque brique, et ce qui se passerait sans elle.

| Brique | Rôle | Sans elle… |
| --- | --- | --- |
| **WebRTC** (via Trystero) | Transport direct entre navigateurs. | Il faudrait un serveur pour relayer chaque message. |
| **Relais Nostr publics** | Uniquement pour se trouver et ouvrir la connexion (signalisation). | Il faudrait héberger et maintenir notre propre serveur de signalisation. |
| **Yjs (CRDT)** | Chaque copie évolue seule puis converge, sans arbitre central. | Il faudrait un serveur qui décide de l'ordre et résout les conflits. |
| **IndexedDB** (`y-indexeddb`) | Copie locale persistante : affichage immédiat et mode hors ligne. | Chaque visite démarrerait sur un mur vide en attendant le réseau. |
| **WebCrypto** (signatures) | Prouve qu'un contenu vient de la clé déclarée et n'a pas été modifié. | N'importe quel pair pourrait usurper ou altérer un message. |
| **Validation et limites de débit** | Bloque les données malformées, trop grosses ou trop rapides. | Un seul pair défectueux pourrait saturer ou corrompre le mur. |
| **BroadcastChannel** | Synchronise plusieurs onglets du même navigateur. | Deux onglets ouverts afficheraient des états différents. |

**Ce que nous n'avons pas ajouté** : pas de base de données du mur, pas d'API de messages, pas de compte utilisateur. Moins de composants signifie moins de données personnelles à protéger, moins d'infrastructure à faire tourner et moins de points de panne.

---

## 3. Pourquoi c'est la meilleure approche pour ce musée

### Sobriété

Le contenu du mur ne transite par aucun serveur applicatif. Il n'y a ni stockage central à alimenter, ni base de données à sauvegarder, ni serveur de messages à garder allumé pour le mur. Les relais servent seulement à la mise en relation.

### Respect des données

Les souvenirs ne sont pas rassemblés dans une base unique contrôlée par le projet. Il n'y a ni compte, ni mot de passe, ni e-mail. L'identité est une paire de clés créée dans le navigateur, et la clé privée n'est **pas exportable**.

### Résilience

- **Local d'abord** : `ready` attend le stockage local, jamais le réseau. L'interface s'affiche avant même que la découverte des pairs soit terminée.
- **Dégradation progressive** : sans WebRTC ou sans autre visiteur, le P2P reste en recherche ou hors ligne. Sans IndexedDB, il passe en mode mémoire. Dans tous les cas, **les salles du musée restent visitables**.
- **Auto-réparation** : à l'arrivée d'un pair, les vecteurs d'état Yjs sont comparés et seules les mises à jour manquantes sont échangées. Une demande perdue ou rejetée peut être relancée. Un souvenir vérifié qui serait supprimé ou remplacé par un pair est réécrit par les répliques qui le possèdent.

### Cohérence avec le récit

Un musée de 2046 dont la mémoire appartient à ses visiteurs, et pas à une plateforme : la technique raconte la même histoire que l'expérience.

---

## 4. Pourquoi notre approche dépasse une architecture classique

L'approche habituelle repose sur un serveur central : base de données, API ou WebSocket, ou un service hébergé comme Firebase ou Supabase. Voici ce que notre P2P apporte en plus.

| Critère | Architecture centralisée classique | Notre P2P |
| --- | --- | --- |
| **Hors ligne** | Page vide ou erreur sans réseau. | Le mur s'affiche depuis IndexedDB avant tout appel réseau. |
| **Données des visiteurs** | Stockées dans une base centrale à protéger. | Aucun serveur du projet ne transporte ni ne stocke le mur. |
| **Infrastructure** | Base à sauvegarder, serveur temps réel à maintenir. | Rien à faire tourner pour le mur. |
| **Comptes** | Inscription, e-mail, mot de passe. | Une paire de clés créée dans le navigateur, sans compte. |
| **Authenticité** | On fait confiance à ce que le serveur stocke. | Chaque message est signé (Ed25519, ou ECDSA P-256 en secours) et vérifié. |
| **Conflits** | Souvent « la dernière écriture gagne » : des modifications se perdent. | Yjs (CRDT) : les modifications faites hors ligne fusionnent sans perte. |
| **Abus** | Dépend d'une modération côté serveur. | Tailles bornées, débit limité par pair, validation stricte avant affichage. |
| **Reprise** | Rechargement complet après une coupure. | Seules les mises à jour manquantes sont échangées ; les souvenirs vérifiés sont réécrits s'ils sont altérés. |
| **Panne** | Le serveur tombe, la fonctionnalité tombe. | Sans WebRTC, mode local ; sans IndexedDB, mode mémoire ; le musée reste visitable. |
| **Dépendance** | Lié à un fournisseur. | Relais remplaçables (`relayUrls`), configuration WebRTC personnalisable (`rtcConfig`). |
| **Récit** | La mémoire appartient à la plateforme. | La mémoire du musée appartient à ses visiteurs. |

---

## 5. Ce que le jury peut vérifier en 2 minutes

1. Ouvrez le musée dans **deux navigateurs** (ou deux appareils) en HTTPS.
2. Dans le premier, ajoutez un souvenir sur le mur : il apparaît dans le second.
3. Envoyez un message dans le chat : même résultat.
4. **Coupez le réseau** du premier navigateur et rechargez la page : le musée et le mur local sont toujours là.
5. Ouvrez l'onglet Réseau des outils de développement : aucune requête vers notre Worker ne transporte le contenu du mur.

---

## 6. Sécurité

- **Signatures dans des domaines distincts** pour la présence, les souvenirs et le chat. Une signature valable dans un domaine ne peut pas être réutilisée dans un autre.
- **Encodage canonique** avant signature : l'émetteur et les destinataires vérifient exactement les mêmes octets.
- **Validation complète** de la structure, des limites, de la clé publique et de la signature. Un enregistrement invalide n'atteint jamais l'interface.
- **Contenus affichés comme du texte**, jamais interprétés comme du HTML.
- **Limites fixes** : 280 caractères par texte, 500 messages de chat, environ 1 Mio par document, ainsi que des limites sur les trames, les vecteurs d'état et le débit par pair et par salle.

---

## 7. Architecture

```text
Interface du musée
       │ API publique (`src/p2p/index.ts`)
       ▼
Module P2P du navigateur
  ├─ présence signée et éphémère
  ├─ Yjs : document partagé, murs et chat
  ├─ signatures et validation
  └─ IndexedDB : identité et copie locale du document
       │
       ├─ relais Nostr publics : découverte / signalisation WebRTC
       └─ WebRTC : échanges directs entre pairs
```

### Deux flux séparés

- **Présence du hall** (`openPresence`) : annonces signées et éphémères, non stockées dans IndexedDB, qui disparaissent à la fermeture de l'onglet. Elle utilise un `appId` dédié (`ndi2026-musee-2046-presence`) et la salle `hall`.
- **Mur et chat** (`openWall`) : document Yjs persistant. Chaque salle a son propre stockage local (`musee-2046-room-v1-<roomId>`).

Séparer ces deux flux évite qu'un trafic de présence perturbe la synchronisation du mur.

### Relais configurables

Relais par défaut : `wss://relay.primal.net`, `wss://nostr.data.haus`, `wss://relay.momostr.pink` et `wss://nostr.bitcoiner.social`. Ils sont remplaçables avec `relayUrls` (de 1 à 8 URL WSS). `rtcConfig` permet de fournir sa propre configuration WebRTC, par exemple des serveurs TURN. Aucun fournisseur n'est imposé.

### Frontière avec le reste du site

Le Worker du dépôt sert d'autres fonctions du site. L'intégration optionnelle Data Detective (détection des doublons de planètes) n'envoie un instantané réduit que si le visiteur déclenche explicitement la vérification. Elle ne transmet ni clé, ni identifiant de transport, ni contenu du mur.

---

## 8. Utiliser le module

```ts
import {
  isP2PSupported,
  loadOrCreateIdentity,
  openWall,
} from './p2p';

if (isP2PSupported()) {
  const identity = await loadOrCreateIdentity();
  const wall = await openWall('hall-2046', { identity });
  await wall.ready;
  wall.subscribe(({ memories, chat, connection }) => {
    // L'interface affiche les données validées comme du texte.
  });
  await wall.addMemory('Un souvenir de visite');
  await wall.sendChat('Bonjour !');
  // À la fermeture de l'interface : await wall.close();
}
```

Le mode complet requiert un contexte sécurisé (HTTPS ou `localhost`) ainsi que les API IndexedDB, WebCrypto et WebRTC. `isP2PSupported()` détecte ces capacités, mais l'affichage des salles ne dépend jamais de son résultat.

---

## 9. Repères dans le code

| Fichier | Rôle |
| --- | --- |
| `web/src/p2p/index.ts` | API publique du module |
| `web/src/p2p/room.ts` | Salles Trystero, transport Yjs, persistance locale et reprise de synchronisation |
| `web/src/p2p/wall.ts` | API du mur, signatures, validation, exposition des souvenirs et du chat |
| `web/src/p2p/presence.ts` | Présence temporaire et annonces signées |
| `web/src/p2p/identity.ts` | Création et stockage local des clés |
| `web/src/p2p/signing.ts`, `canonical.ts` | Signatures et encodage canonique |
| `web/src/p2p/validation.ts`, `rate.ts` | Validation des entrées et contrôle du débit |
| `web/src/p2p/support.ts` | Détection des capacités nécessaires |

**Testé** : `web/src/p2p/*.test.ts` couvre les signatures, la validation, la persistance, la synchronisation, la reprise et les limites de débit.

---

## En résumé pour le jury

Nous n'avons pas choisi le P2P pour la difficulté technique. Nous l'avons choisi parce que c'est la seule architecture où **la mémoire du musée appartient à ses visiteurs**, où **le site fonctionne sans réseau**, et où **aucun serveur du projet ne détient leurs messages**. Chaque brique a un rôle précis, chaque message est vérifié, et chaque comportement est testé.
