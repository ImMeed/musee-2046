# Choix techniques du P2P

Ce document explique pourquoi et comment le musée met en place la présence des visiteurs et le « Mur des souvenirs » en pair-à-pair (P2P). L’implémentation se trouve dans `web/src/p2p/` ; son point d’entrée public est `web/src/p2p/index.ts`.

## Objectifs et contraintes

- Garder le musée utilisable même sans connexion, sans autre visiteur ou sans support WebRTC.
- Faire appliquer les changements localement sans attendre le réseau.
- Éviter qu’un serveur applicatif transporte ou stocke les souvenirs et les messages du mur.
- Vérifier l’origine et la forme des messages reçus avant de les exposer à l’interface.
- Limiter l’impact d’un pair défectueux : taille des données, débit, validation et reprise de synchronisation.

Le serveur Worker présent dans le dépôt répond à d’autres fonctions du site. Le transport du mur et de la présence utilise WebRTC entre navigateurs ; ces contenus ne sont pas envoyés à ce Worker.

## Architecture retenue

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

Les relais Trystero servent à trouver les pairs et à négocier l’ouverture de connexions. Une fois la connexion établie, les mises à jour Yjs et les messages transitent directement entre navigateurs. Les relais ne constituent donc pas une base de données ni un serveur de contenu pour le mur.

## Pourquoi Trystero et WebRTC ?

Trystero fournit le mécanisme de salles et de signalisation nécessaire pour établir des connexions WebRTC sans déployer notre propre service de signalisation. Le transport est adapté à un mur temporaire partagé entre visiteurs d’une salle, et évite d’acheminer les échanges du mur par un serveur applicatif contrôlé par le projet.

Les relais configurés par défaut sont `wss://relay.primal.net`, `wss://nostr.data.haus`, `wss://relay.momostr.pink` et `wss://nostr.bitcoiner.social`. Ils sont remplaçables par `relayUrls` (de 1 à 8 URL WSS). `rtcConfig` permet aussi de fournir une configuration WebRTC, par exemple des serveurs TURN pour un réseau qui bloque certaines connexions directes.

Ce choix a une limite importante : STUN aide à traverser beaucoup de NAT, mais il n’y a pas de TURN configuré par défaut. Certains pare-feu d’entreprise ou NAT symétriques empêchent donc des pairs de se joindre. Dans ce cas, le P2P peut rester en recherche ou hors ligne ; les visiteurs peuvent toujours parcourir le musée.

## Deux flux distincts

### Présence du hall

`openPresence` annonce une session et, si disponible, le nom de planète choisi. Les sessions sont éphémères : elles ne sont pas conservées dans IndexedDB et disparaissent au départ de l’onglet. Une identité de navigateur peut toutefois être reconnue par le hachage de sa clé publique. Plusieurs onglets peuvent également échanger localement par `BroadcastChannel` lorsque le navigateur le permet.

La présence utilise un `appId` séparé (`ndi2026-musee-2046-presence`) et la salle `hall`. Cette séparation évite de mélanger le canal de présence et celui du document du mur.

### Mur des souvenirs et chat

`openWall(roomId, { identity })` ouvre la salle de données. Les souvenirs et les messages du chat sont représentés dans un document Yjs. Yjs est un CRDT : chaque navigateur peut modifier sa copie indépendamment, puis les mises à jour convergent lorsqu’elles sont échangées. Cela convient à un mur sans serveur central ni coordinateur unique.

La persistance repose sur `y-indexeddb`. `ready` attend la réponse du stockage local, jamais celle d’un pair : l’interface peut afficher la copie présente sur l’appareil avant que la découverte réseau soit terminée. Si IndexedDB est indisponible ou ne répond pas à temps, le module passe en mode mémoire ; cette copie ne survivra alors pas au rechargement.

Chaque salle possède un stockage local distinct (`musee-2046-room-v1-<roomId>`). Le protocole borne le texte à 280 caractères, l’historique du chat à 500 messages et le document à environ 1 Mio. Les trames, vecteurs d’état et débits sont aussi limités afin de réduire les abus et les problèmes de synchronisation.

## Identité et signatures

À la première utilisation, `loadOrCreateIdentity` crée une paire de clés WebCrypto. Le module privilégie Ed25519 et utilise ECDSA P-256 avec SHA-256 si Ed25519 n’est pas disponible. La clé privée est non exportable et stockée dans IndexedDB ; la clé publique peut être partagée pour vérifier les messages.

Chaque annonce de présence, souvenir et message de chat est signé dans un domaine distinct. Les champs sont sérialisés sous une forme canonique avant signature, pour que l’émetteur et les destinataires vérifient les mêmes octets. La validation contrôle la structure, les limites, la clé publique et la signature ; un enregistrement invalide est écarté avant d’atteindre l’interface.

Une signature démontre qu’un contenu a été produit par la clé correspondante et n’a pas été modifié. Elle ne prouve pas l’identité civile de la personne, ne rend pas un pair honnête et n’empêche pas quelqu’un de créer plusieurs clés.

## Synchronisation, réparation et limites de confiance

À l’arrivée d’un pair, le module échange les vecteurs d’état Yjs pour demander les mises à jour manquantes. Des limites par pair et par salle filtrent les flux trop volumineux ou trop rapides. Les demandes de synchronisation peuvent être retentées après une réponse perdue ou une mise à jour rejetée.

Le protocole du mur ne prévoit pas de suppression ou de modification légitime d’un souvenir publié. Une réplique qui a déjà vérifié un souvenir peut le réécrire si un autre pair le supprime ou le remplace. Cela aide à réparer certaines divergences, mais ce n’est ni un vote ni un quorum : si aucune réplique disponible ne possède le souvenir, le module ne peut pas le restaurer. Le document ne prétend pas fournir de consensus entre tous les visiteurs.

Les limites de sécurité et de confidentialité sont les suivantes :

- Les pairs directs peuvent connaître l’adresse IP utilisée par WebRTC.
- Les relais publics peuvent observer les métadonnées de découverte et les offres de connexion, même s’ils ne reçoivent pas le contenu échangé ensuite sur le canal WebRTC.
- Il n’y a pas d’autorité centrale pour imposer l’unicité des noms de planète ou des identités.
- Le pair distant peut être malveillant ; validation, signatures et limites réduisent certains risques sans remplacer un serveur de confiance.
- Le P2P nécessite un contexte sécurisé du navigateur (HTTPS ou `localhost`) et la disponibilité des API IndexedDB, WebCrypto et WebRTC pour le mode complet.

## Frontière avec les services du site

La présence et le mur sont côté navigateur. Une fonction distincte, l’intégration optionnelle Data Detective pour vérifier les doublons de planètes, peut envoyer un instantané réduit à son service lorsqu’un visiteur déclenche explicitement la vérification. Elle ne transmet ni clé, ni identifiant de transport, ni contenu du mur. Ce flux HTTP n’est pas le transport P2P et son existence ne change pas le trajet direct des souvenirs et du chat.

## Utiliser le module

Les consommateurs importent depuis l’entrée publique plutôt que depuis les fichiers internes :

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
    // L’interface affiche les données validées comme du texte.
  });
  await wall.addMemory('Un souvenir de visite');
  await wall.sendChat('Bonjour !');
  // À la fermeture de l’interface : await wall.close();
}
```

`isP2PSupported()` permet à l’interface de détecter si le contexte dispose des capacités requises. Le musée ne doit pas dépendre de la réussite de cette vérification pour afficher ses salles.

## Repères dans le code

| Fichier | Rôle |
| --- | --- |
| `web/src/p2p/index.ts` | API publique du module |
| `web/src/p2p/room.ts` | salles Trystero, transport Yjs, persistance locale et reprise de synchronisation |
| `web/src/p2p/wall.ts` | API du mur, signatures, validation et exposition des souvenirs / du chat |
| `web/src/p2p/presence.ts` | présence temporaire et annonces signées |
| `web/src/p2p/identity.ts` | création et stockage local des clés |
| `web/src/p2p/signing.ts`, `canonical.ts` | signatures et encodage canonique |
| `web/src/p2p/validation.ts`, `rate.ts` | validation des entrées et contrôle du débit |
| `web/src/p2p/support.ts` | détection des capacités nécessaires |

Les tests du module se trouvent dans `web/src/p2p/*.test.ts` et vérifient notamment les signatures, la validation, la persistance, la synchronisation, la reprise et les limites de débit.
