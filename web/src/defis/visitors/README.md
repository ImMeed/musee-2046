# Le mur des visiteurs — Rôle F (AXOPEN « Débranchez le serveur ! » + Data Detective)

Objet du hall : le **mur des visiteurs** (« Live visitors' wall », menu Défis → « Le mur des visiteurs »).
On y voit qui visite le musée en ce moment, on y laisse des souvenirs, et le **Compteur d'âmes** vérifie
que le nombre de visiteurs affiché est juste : une âme = un navigateur.

Tout circule **de navigateur à navigateur**. Notre back-end ne relaie rien.

| Brique | Où | Doc |
|---|---|---|
| Couche P2P (présence, votes, mur, âmes) | `web/src/p2p` | [`web/src/p2p/README.md`](../../p2p/README.md) |
| Vérification Data Detective | `services/data-detective` | [`services/data-detective/README.md`](../../../../services/data-detective/README.md) |
| Routes et architecture | — | [`documentation/MICROSERVICES_AND_ENDPOINTS.md`](../../../../documentation/MICROSERVICES_AND_ENDPOINTS.md) |
| Hall of Fame (votes P2P contrôlés) | `web/src/defis/halloffame` | [`README.md`](../halloffame/README.md) |

## État au 4 décembre 2026

| Élément | État |
|---|---|
| Librairie `web/src/p2p` (présence, votes, mur, Compteur d'âmes, client Data Detective) | Livrée et testée (Vitest) |
| `useMuseum()` : `peers` depuis `openPresence`, `votes` depuis `openVotes` | Branché dans `web/src/shared/museum.tsx` |
| Microservice Data Detective (`case-soul-counter`) | Livré, testé, exemples réels dans la documentation |
| Panneau `Panel.tsx` + `soulsConfig.ts` | Compteur d'âmes, mur des souvenirs, chat, export JSON |

Ces fichiers sont sur la branche `defi/p2p-data-detective` et ne sont pas encore fusionnés dans `main`.

| Fichier | Rôle |
|---|---|
| `Panel.tsx` | Panneau : état P2P, compteur, vérification, décision, mur, chat, export |
| `soulsConfig.ts` | `VITE_DETECTIVE_URL`, libellés d'état, table des sessions, `buildLocalExport` |

## 1. Ce que fait le défi

1. **Présence en direct** : chaque onglet annonce sa présence, signée avec la clé de son navigateur
   (`openPresence`). La liste vit uniquement en mémoire : fermer l'onglet fait disparaître la session.
   L'en-tête affiche l'état (`P2P actif (WebRTC)`, `Connexion P2P…`, `Mode local (IndexedDB)`,
   `Hors ligne (données locales)`, `P2P indisponible (HTTPS requis)`), le stockage et l'empreinte de la clé.
2. **Mur des souvenirs et chat en direct**, par salle du musée (sélecteur « Salle » : une salle Yjs par
   `RoomId`, ex. `sante`) : souvenirs (« Épingler le souvenir ») et messages (« Envoyer ») signés, synchronisés
   en Yjs (`openWall`). Un souvenir que
   personne ne touche s'estompe : sa fraîcheur décroît en `exp(−âge / 30 jours)` et il est masqué (pas
   supprimé) sous 0,15, soit après environ 57 jours (`fading.ts`). `restoreMemory` le ravive.
3. **Compteur d'âmes** : le nombre brut de sessions compte chaque onglet. Deux onglets du même navigateur
   ont la même empreinte (`participantHash` = SHA-256 de la clé publique) : ce sont **une** âme.
   Le contrôle trouve ces doublons, chiffre l'écart, et le visiteur accepte la correction ou la laisse
   signalée avec un motif.

## 2. Ce que fait le back-end, et pourquoi (TEAM.md §6)

Le Worker Cloudflare (`server/src/index.ts`) ne fait que :

- servir le site et `exhibits.json` (`GET /api/exhibits`), accepter un exposé validé par DocAgent (`POST /api/exhibits`) ;
- garder les **salles allumées** partagées avec curl (`GET /api/state`, `POST /api/rooms/:id/light`) ;
- appeler l'IA pour le gardien et DocAgent, pour garder la clé Groq secrète ;
- rendre la version texte pour curl.

Il n'a **aucune** route de votes, de présence ou de mur, ni de WebSocket. Pourquoi ces routes-là restent
serveur : le contenu du musée doit exister quand personne n'est connecté, curl ne parle pas WebRTC, et une
clé d'API ne peut pas vivre dans le navigateur. Tout le reste est P2P.

Le microservice Data Detective est séparé : il n'est appelé que sur **clic explicite**, avec un
instantané pseudonymisé (`sess-a`, `p1`…), jamais le flux de présence.

## 3. Les trois piliers AXOPEN « Débranchez le serveur ! »

### 3.1 Moins de code serveur et moins de temps d'exploitation

Estimation, à prendre comme un ordre de grandeur et pas comme une mesure.

| | Architecture classique REST + WebSocket + base | Musée 2046 |
|---|---|---|
| Serveur temps réel (salles, diffusion, reconnexion) | ≈ 300–500 lignes + un processus toujours allumé | 0 : Trystero + relais publics |
| API votes / mur / présence + validation | ≈ 300–400 lignes | 0 côté serveur ; validation dans chaque navigateur (`validation.ts`) |
| Base de données (schéma, migrations, sauvegardes) | ≈ 150–250 lignes + une base hébergée | 0 : IndexedDB dans chaque navigateur |
| Authentification / sessions | ≈ 200–400 lignes | 0 : clé Ed25519 / P-256 par navigateur, signatures |
| Limitation de débit, anti-abus | ≈ 100–200 lignes | Côté client (`rate.ts`) |
| **Total serveur évité** | **≈ 1 000 à 1 750 lignes**, plus 1 à 2 jours-personne de mise en place et de déploiement | **0 ligne serveur** pour le temps réel |

Honnêtement : le code n'a pas disparu, il a **changé de côté**. La librairie `web/src/p2p` compte
3 108 lignes de source et 1 975 lignes de tests, parce que chaque navigateur doit faire lui-même la
vérification que ferait un serveur (signatures, schéma, réparation). Le gain réel est l'exploitation :
aucun serveur temps réel ni base à surveiller, sauvegarder ou payer.

### 3.2 Coût d'infrastructure ≈ 0 €

| Poste | Coût |
|---|---|
| Worker Cloudflare (site, musée, salles allumées, IA) | 0 € — Cloudflare Workers Free |
| KV `MUSEUM_KV` (ajouts DocAgent, salles allumées) | 0 € — offre gratuite |
| Signalisation P2P | 0 € — 4 relais Nostr publics |
| Transport des votes, de la présence, du mur | 0 € — WebRTC direct entre visiteurs |
| Stockage des votes et du mur | 0 € — IndexedDB de chaque visiteur |
| Data Detective | 0 € en local ; un petit hôte Node suffit en ligne |
| IA (gardien, DocAgent) | 0 € — offre gratuite Groq, limitée en débit |

Le nombre de visiteurs n'augmente pas la facture du temps réel : chaque visiteur apporte sa propre
bande passante et son propre stockage.

### 3.3 Réappropriation des données

- Les données du mur et des votes sont **chez le visiteur** : IndexedDB `musee-2046-room-v1-<roomId>`
  (ex. `musee-2046-room-v1-sante` pour le mur de la salle Santé, `musee-2046-room-v1-hof-votes` pour les
  votes). Sa clé est dans `musee-2046-identity`, et elle ne part jamais.
- Bouton **« Exporter mes données locales (JSON) »** : télécharge `musee-2046-mes-donnees.json`
  (format `musee-2046-visiteurs-v1`, `buildLocalExport`) avec les souvenirs et messages de la salle
  affichée (marqués `mine` quand ils sont signés par ce navigateur), la dernière décision du Compteur
  d'âmes et le dernier `reviewId`. Aucune clé ni identifiant de transport, seulement l'empreinte courte
  de l'identité.
- Il peut tout effacer en vidant les données du site dans son navigateur. Personne d'autre n'en garde une
  copie centrale.

### 3.4 Limites, dites franchement

| Limite | Conséquence | Ce qu'on fait |
|---|---|---|
| **Modération locale** | Personne ne peut supprimer un souvenir pour tous. | Chaque navigateur rejette ce qui est mal formé, mal signé ou trop long (280 caractères) et limite le débit. Il n'y a pas de modérateur central. |
| **Éviction IndexedDB** | Le navigateur peut effacer le stockage (mode privé, manque de place, nettoyage). | La salle continue en mémoire (`persistence: "memory"`) et se resynchronise depuis un pair connecté. Si personne n'est en ligne, ces données sont perdues. |
| **1 âme = 1 navigateur** | Deux navigateurs (ou un mode privé) de la même personne comptent pour deux âmes. Deux personnes sur un même profil comptent pour une. | Le Compteur d'âmes l'affiche comme une règle, pas comme une preuve d'identité. |
| **Identité auto-déclarée** | La clé prouve « même navigateur », pas « même personne ». Effacer le stockage crée une nouvelle âme. | Pas de compte, par choix. |
| **NAT, pas de TURN** | Derrière certains pare-feu, deux pairs ne se voient jamais. | Le musée marche en local ; un TURN se branche avec `rtcConfig`. |
| **Horloge** | `joinedAt` et `at` sont déclarés par chaque pair. | Horodatage refusé s'il dépasse 24 h dans le futur. L'ordre des sessions sert seulement à nommer `sess-a`, `p1`… |
| **Relais publics** | Ils voient les IP et les offres de connexion. Ils peuvent tomber. | 4 relais en parallèle ; remplaçables avec `relayUrls`. Aucune donnée du musée ne passe par eux. |

## 4. Conformité BGH « Data Detective » : le Compteur d'âmes

Dossier `case-soul-counter`, règle `sum_deduplicate`, unité `âmes`.

| Exigence | Où |
|---|---|
| Voir les données sources et la règle de calcul | `buildSoulSnapshot` → fiches `{ recordId: "sess-a", participantHash: "p1", value: 1, gallery: "hall" }` ; règle « doublon exact sur (participantHash) : la première fiche est gardée » |
| Rejouer une anomalie sans toucher aux sources | `withReplayedDuplicate(sessions)` : copie **locale** avec une session dupliquée, jamais diffusée ; réponse `sourceDataPreserved: true` |
| Comparer avant / après | `comparison` : `initialValue` → `estimatedCorrectedValue`, `delta`, `deltaPercent` (ex. 3 → 2 âmes, −1, −33,33 %) |
| Preuve reproductible | `proofHash` SHA-256 ; `reviewId = rev_` + 32 hex ; revérifié à chaque relecture |
| Accepter ou laisser signalé, avec un motif visible | `submitSoulDecision` → `POST /api/v1/reviews/:reviewId/decisions` ; motif de 5 à 1000 caractères (obligatoire pour signaler, facultatif pour accepter : « Contrôle accepté. » est envoyé par défaut) |
| La décision survit au rechargement | `GET /api/v1/cases/case-soul-counter/reviews/latest` ; miroir local `musee-2046-soul-decision` |
| Double clic sans double décision | `Idempotency-Key` déterministe `souls-<fnv1a64>-<fnv1a64>` |
| Service absent | Calcul local (`source: "local"`), décision gardée sur l'appareil (`persisted: "local"`) avec la raison affichée |

Exemple réel de requête et de réponse : [`documentation/MICROSERVICES_AND_ENDPOINTS.md` §3.5](../../../../documentation/MICROSERVICES_AND_ENDPOINTS.md#35-exemple-réel--compteur-dâmes-case-soul-counter).

## 5. Parcours jury (90 secondes)

Préalable : site en HTTPS (ou `localhost`), Data Detective lancé, `VITE_DETECTIVE_URL` renseigné.

| Temps | Action | Ce qu'on doit voir |
|---|---|---|
| 0–15 s | Ouvrir le hall, cliquer le **mur des visiteurs** | `P2P actif (WebRTC)` ou `Connexion P2P…`, le grand compteur « âmes dans le hall », la table « Sessions en direct » |
| 15–30 s | Ouvrir le site dans un **second onglet** du même navigateur, puis dans un **autre navigateur** | 3 sessions mais 2 âmes pseudonymes : le compteur brut dit 3 |
| 30–45 s | Cliquer **Vérifier ce compteur** | « Instantané figé des sessions » (`sess-a` / `p1`…), doublon `sess-c → sess-a`, **3 → 2 âmes (−33,33 %)**, badge « Données sources préservées », `proofHash` copiable |
| 45–60 s | Cliquer **Rejouer un doublon** (copie locale) | Un doublon de plus, nouvel écart, nouveau `proofHash` ; les autres pairs ne voient rien |
| 60–75 s | Écrire un motif, cliquer **Laisser signalé** (ou laisser vide et **Accepter la correction**) | La décision, son motif, l'auteur, l'heure |
| 75–90 s | Recharger (F5) et rouvrir le panneau | **Dernière vérification enregistrée** : même décision, même motif, même `proofHash` |

Bonus : épingler un souvenir dans un onglet, le voir arriver dans l'autre ; cliquer
**Exporter mes données locales (JSON)** ; ouvrir **Limites honnêtes du pair-à-pair**.
Sans `VITE_DETECTIVE_URL`, le panneau l'indique et vérifie sur l'appareil, sans rien envoyer.

## 6. Tests

```sh
cd web
npx vitest run src/p2p            # présence, âmes, détective, décisions, votes, mur
cd ../services/data-detective
npm test                          # moteur + service
```
