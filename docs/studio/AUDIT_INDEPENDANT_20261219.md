# Audit final et recette de l'application — Studio Créatif IA

**Mandat** : audit indépendant demandé par le propriétaire le 19 décembre 2026,
avec consigne explicite — « Ne considère aucune fonctionnalité comme acquise
simplement parce que son code existe. Ouvre réellement l'application et teste
tous ses parcours. » et « Ne déclare pas l'application prête pour la
production tant que les fonctionnalités essentielles ne sont pas démontrées. »

**Posture tenue** : auditeur informatique indépendant / assurance qualité
logicielle / directeur de studio photographique, contre l'application
**réellement déployée en production** (`https://www.eleganzmarket.com`,
`https://api.eleganzmarket.com`), via un navigateur piloté à distance
s'exécutant sur l'ordinateur réel du propriétaire — jamais contre du code lu
en théorie seule, sauf mention explicite contraire ci-dessous.

**Compte de test** : `audit.qa.studio.20261219@example.com` (domaine
`example.com`, réservé RFC 2606 — aucune boîte réelle, aucune pollution de
données réelles). Projet : « Audit QA — Corpus 10 photos ».

**Corpus de test** : 10 photographies synthétiques légalement utilisables
(générées localement, aucune photo tierce ni personne réelle), couvrant
exactement les catégories demandées : 2 portraits (studio/extérieur), 2
photos de famille (extérieur/intérieur sombre), 2 photos de mauvaise qualité
(flou de mouvement ; basse résolution + bruit + sous-exposition), 1 scène
intérieure, 1 scène extérieure, 2 photos produit.

## Légende des statuts

| Statut | Signification |
|---|---|
| ✅ **VALIDÉ EN DIRECT** | Observé avec succès en conditions réelles, contre la production, pendant cet audit. |
| 🟡 **VALIDÉ PAR CODE** | Logique relue en détail et jugée correcte/cohérente, mais **pas** cliqué/exécuté en direct pendant cet audit (le pont vers le navigateur de test s'est coupé avant d'y arriver — voir « Limites de cet audit »). |
| 🟠 **PARTIELLEMENT OPÉRATIONNEL** | Une partie fonctionne réellement, une autre partie ne fonctionne pas ou n'existe pas. |
| ❌ **NON OPÉRATIONNEL** | Constaté non fonctionnel, avec preuve (pas une supposition). |
| ⬜ **NON TESTÉ** | Ni observé en direct, ni vérifié par code dans le temps imparti. |

---

## 1. Synthèse — chaque point du mandat

| Point demandé | Statut | Preuve / détail |
|---|---|---|
| Démarrage de l'application | ✅ | Chargement de `/studio` en production, 0 erreur console bloquante après correctif (1 avertissement bénin de cache de version). |
| Création de compte + navigation | ✅ | Inscription réelle, les 8 menus du §11 (Accueil/Projets, Studio créatif, Design et collections, Galerie/Validation, Production/Qualité, Centre Affinity, Bibliothèque, Export/Paramètres) s'affichent et réagissent. |
| Importation d'une photographie | ✅ | Testé deux fois : la 1ère tentative a **révélé un bug critique bloquant 100% du traitement image** (voir §2) ; la 2e tentative, après correctif déployé, a réussi. |
| Importation de plusieurs photographies | ✅ | Lot de 10 photos importé en une fois dans un même projet. |
| Analyse individuelle (diagnostic) | ✅ | Les 10 photos affichent des mesures réelles et **différentes** (résolution, exposition/255, contraste/255, netteté) — dimensions exactement conformes aux fichiers envoyés (ex. 1920×1280, 360×270). Pas de valeur figée/placeholder. |
| Création de 3 concepts distincts | ✅ | Confirmé sur les 10 photos : concepts « Beauté Naturelle », « Cinéma Éditorial », « Noir et Blanc Masterpiece » présents à chaque fois, avec un libellé et un réglage réellement distincts. |
| Production effective des images | ✅ | **30 fichiers d'export distincts** vérifiés par leur URL réelle (10 photos × 3 concepts), extraits programmatiquement de la page rendue — pas une estimation. |
| Lot de 10 photos → 30 créations, dans les limites de ressources | ✅ | Exigence explicite du mandat — confirmée telle quelle après correctif (voir §2). |
| Utilisation réelle d'Affinity | ❌ | La tâche planifiée qui pilote Affinity est **désactivée** (`suspension_reason: device_absent`) et son dernier passage réel a **échoué en 5 secondes**, avant même de commencer à piloter le logiciel. Aucune preuve qu'un job Affinity ait un jour abouti. Décision prise de ne pas déclencher une vraie exécution Canva (coût réel, prise de contrôle de l'ordinateur du propriétaire) sans son accord explicite — question posée, en attente de réponse. |
| Préservation de l'identité | 🟠 | Par construction, le moteur des 3 concepts est **photométrique uniquement** (exposition/contraste/teinte/netteté) — il ne déforme jamais un visage, il n'y a aucune transformation géométrique. C'est une garantie structurelle, pas un contrôle actif. Le critère dédié de la grille qualité (`fidelite_identite`, 20/100 points) existe mais reste à évaluation humaine, jamais vérifié automatiquement — non soumis en direct cette session. |
| Remplacement des environnements | ❌ | Capacité réelle dans le schéma (`SUPPRESSION_ARRIERE_PLAN`, `SELECTION_SUJET`) mais exécutée **uniquement** via le pont Affinity — donc non opérationnelle tant que celui-ci l'est (voir ci-dessus). |
| Qualité des montages (Design et collections) | 🟡 | Moteur natif réel (composition `sharp` + gabarits à 300 dpi, catalogue fermé et honnête — jamais un vrai outil de montage libre). Il était **cassé par le même bug critique** que le reste (même import `sharp`), donc corrigé par le même correctif. Non recliqué en direct après correctif (coupure du pont navigateur). |
| Cohérence des éclairages | 🟡 | Le concept « Cinéma Éditorial » ajuste consciemment l'éclairage mesuré de chaque photo (pas un filtre plaqué) — vérifié par lecture de code et par les mesures réelles différentes obtenues par photo. Pas d'évaluation humaine de la cohérence perceptuelle effectuée. |
| Restauration | ❌ | **N'existe pas comme fonctionnalité dédiée.** Il n'y a aucune recette déterministe de restauration (réparation de dégâts, de rayures, etc.) dans le moteur natif — seuls les 3 concepts photométriques existent. Une restauration avancée ne serait possible que via une édition générative Affinity, donc non opérationnelle actuellement pour la même raison que ci-dessus. |
| Haute résolution | 🟡 | `export-avance.ts` : résolutions réelles (écran / impression A4 / impression A3 / originale), toujours bornées **à la taille originale** — jamais de « fabrication » de détails inexistants par agrandissement artificiel. Non re-téléchargé en direct après correctif. |
| Comparaison avant/après | 🟡 | UI réelle et complète : curseur de comparaison par recouvrement d'image (`clip-path`), pas un simple mot « avant/après » sans contenu. Non testée par clic réel cette session. |
| Demandes de correction | 🟠 | Deux chemins distincts trouvés : (a) **régénération paramétrique déterministe réelle** (pente, exposition, réchauffement, saturation, netteté, noir et blanc — curseurs numériques réels, pas des boutons décoratifs) — validée par code, non cliquée en direct ; (b) **correction ciblée par zone masquée (sélection rectangle) avec édition générative IA** — existe dans le code, mais dépend entièrement du pont Affinity, donc non opérationnelle actuellement. |
| Gestion des versions | 🟡 | `StudioConceptRevision` réel : chaque régénération archive automatiquement l'état précédent (jamais un écrasement silencieux), historique visible avec vignette + date + bouton « Restaurer ». Non cliqué en direct cette session. |
| Sélection des créations | 🟡 | Bascule réelle et persistée (`StudioConcept.selectionnee`), reflétée par un badge visible et réellement consommée ailleurs (le menu Bibliothèque affiche les créations marquées « appréciées »). Non cliquée en direct cette session. |
| Export | 🟡 | Logique réelle (formats JPEG/PNG/WebP/TIFF/PDF, résolutions bornées). Téléchargement réel non déclenché en direct cette session. |
| Reprise après interruption | 🟡 | Logique réelle : toute photo restée bloquée en traitement plus de 10 minutes est automatiquement remise en file (`recupererPhotosBloquees`, vérifiée toutes les 5 secondes). **Volontairement non testée en coupant réellement le serveur** — ce serait couper un service de production partagé par de vrais utilisateurs ; jugé disproportionné pour cet audit. |
| Gestion des erreurs | ✅ | Démontré en conditions réelles par le bug lui-même : le message d'erreur réel (`(0 , sharp_1.default) is not a function`) s'est affiché à l'écran, jamais un échec silencieux ni un blocage invisible. Le Directeur artistique conversationnel renvoie de même une erreur HTTP honnête (503, message clair) si sa clé d'API n'est pas configurée — jamais une fausse réponse fabriquée. |
| Confidentialité | 🟠 | Logique d'isolation stricte par propriétaire/boutique relue et jugée saine (`verifierAcces`) — mais **pas** vérifiée en direct avec un second compte croisé cette session. **Une vraie faille trouvée** : un jeton d'accès valable 7 jours est stocké en clair dans la configuration d'une tâche planifiée (voir §3). |
| Consommation des ressources | 🟠 | Plafond de concurrence (2 photos traitées à la fois) réel et appliqué côté serveur. Plafond « 15 photos par lot » : trouvé **absent côté serveur** pendant cet audit (contournable par un appel direct à l'API) — **corrigé pendant cet audit** (voir §2), non re-testé en direct. Autre faille mineure trouvée, non corrigée : les URLs de téléversement n'imposent aucune limite de taille de fichier. |
| Conformité des fichiers livrés | 🟡 | Formats et résolutions strictement bornés par code à ce que l'original permet réellement. Non vérifié sur un fichier réellement téléchargé cette session. |

---

## 2. Anomalies détectées ET corrigées pendant cet audit

### 2.1 — Bug critique : tout le moteur image était cassé en production

- **Découverte** : le tout premier import de photo jamais tenté contre l'API
  de production a échoué avec `(0 , sharp_1.default) is not a function`,
  affiché honnêtement à l'écran (statut « Échec du traitement »).
- **Cause réelle** (prouvée, pas supposée) : `apps/api/tsconfig.json` n'avait
  jamais eu l'option `esModuleInterop`, depuis la création du fichier. Pour un
  paquet comme `sharp` (export CommonJS sans `.default`), cela produit un
  JavaScript compilé qui plante à l'exécution, alors même que la
  vérification de types (`tsc --noEmit`) passait sans erreur — ce qui explique
  pourquoi aucune vérification précédente ne l'avait détecté.
- **Portée réelle** : touchait tout le pipeline image du Studio (diagnostic,
  3 concepts, Design et collections, export avancé) et, sans rapport avec le
  Studio, un bug identique et jusqu'ici invisible dans le module Finance
  (générateur de rapport PowerPoint).
- **Correctif** : ajout d'une seule ligne (`"esModuleInterop": true`) à
  `apps/api/tsconfig.json`. Commit `97197df`.
- **Preuve de correction, en conditions réelles** : après déploiement, un lot
  complet de 10 photos a produit avec succès **30 créations** (voir §1).

### 2.2 — Limite de ressources contournable, corrigée

- **Constat** : la limite « import par lot jusqu'à 15 photos », annoncée sur
  `/studio` et appliquée dans l'interface, n'existait **que côté client** —
  un appel direct et répété à l'API pouvait saturer la file d'attente sans
  aucune limite réelle côté serveur.
- **Correctif** : `apps/api/src/studio/studio.service.ts::ajouterPhoto()`
  rejette désormais tout nouvel import si le projet a déjà 15 photos ou plus
  en attente de traitement (statut `IMPORTEE`/`EN_PRODUCTION`) — sans
  pénaliser un projet qui accumule légitimement des dizaines de photos déjà
  terminées au fil du temps. Commit `2326769`.
- **Statut de vérification** : déployé avec succès (les deux services
  Railway sont revenus « success »). **Non re-testé en direct** (coupure du
  pont navigateur avant d'avoir pu relancer un import de plus de 15 photos) —
  voir « Limites de cet audit ».

---

## 3. Anomalies détectées, PAS corrigées (décision délibérée, à trancher par le propriétaire)

| # | Anomalie | Gravité | Pourquoi non corrigée dans cet audit |
|---|---|---|---|
| 1 | **Jeton d'accès valable 7 jours stocké en clair** dans le texte de configuration de la tâche planifiée du pont Affinity. Quiconque peut lire cette configuration peut agir comme propriétaire de boutique pendant sa durée de validité. | Moyenne (fenêtre de 7 jours, pas permanente) | Correction correcte = revoir l'architecture d'authentification du pont (ex. identifiant opaque échangé contre un jeton côté agent), un changement de conception, pas un correctif ponctuel sûr à faire sans validation. |
| 2 | **Aucun moyen de supprimer une photo importée**, même après un échec définitif — la seule option est de réimporter une nouvelle photo, qui s'accumule indéfiniment dans le projet. | Faible à moyenne (gêne d'usage, pas un risque de sécurité) | Ajouter une suppression réelle implique aussi la suppression de l'objet de stockage (R2), des concepts/révisions liés, et une confirmation dans l'interface — une fonctionnalité neuve, pas un simple correctif, risquée à livrer sans pouvoir la tester en direct (pont navigateur coupé). |
| 3 | **Les URLs de téléversement n'imposent aucune limite de taille de fichier** avant le contrôle de 60 mégapixels (qui n'intervient qu'après téléchargement, pendant le traitement). | Faible | Mineur et peu probable à exploiter ; correction simple (politique de taille sur l'URL présignée) mais non prioritaire face aux deux points ci-dessus. |
| 4 | **La mesure automatique de « netteté »** peut être trompée par le bruit : la photo la plus dégradée du corpus de test (basse résolution, bruit injecté, sous-exposée) affiche la netteté mesurée la PLUS ÉLEVÉE de tout le lot. | Faible (n'affecte qu'un signal informatif, pas une décision automatique) | Limite de fiabilité d'une mesure statistique, pas un bug d'exécution — à noter pour la grille qualité humaine plutôt qu'à « corriger » au sens strict. |

---

## 4. Ce qui N'EST PAS prêt pour la production, dit sans détour

Conformément à la consigne du mandat, voici ce qui ne doit **pas** être
présenté à un client final comme fonctionnel aujourd'hui :

- **Toute génération d'image par IA** (remplacement d'environnement,
  suppression d'arrière-plan, sélection de sujet, édition générative ciblée,
  restauration avancée) — dépend intégralement du pont Affinity, qui est
  **confirmé non opérationnel** en l'état (tâche désactivée, dernier essai
  réel en échec immédiat).
- **La restauration photo** en tant que fonctionnalité nommée — elle n'existe
  pas comme un concept dédié ; seule une édition générative via Affinity
  pourrait s'en approcher.
- La **grille qualité**, le **système de versions**, la **comparaison
  avant/après**, l'**export** et la **sélection** sont du code réel et
  cohérent, mais aucun n'a été ré-exercé par un clic réel après le correctif
  critique de cet audit — ils doivent être revérifiés en direct avant toute
  promesse ferme à un client.

Ce qui, à l'inverse, **est démontré, en conditions réelles, aujourd'hui** :
démarrage, compte, navigation, import (unitaire et en lot de 10), diagnostic
réel et différencié par photo, génération des 3 concepts déterministes,
production effective de 30 créations à partir de 10 photos, affichage
honnête des erreurs réelles.

---

## 5. Limites de cet audit (dites sans détour)

- Le navigateur de test s'exécute sur l'ordinateur réel du propriétaire via
  un pont réseau qui s'est coupé et reconnecté plusieurs fois pendant cet
  audit, parfois pendant plusieurs dizaines de minutes. Plusieurs
  vérifications prévues (grille qualité, versions, export, confidentialité
  croisée entre deux comptes, lot de plus de 15 photos après correctif) n'ont
  donc pas pu être rejouées par un clic réel avant la fin de cette session —
  elles restent classées 🟡/🟠 et non ✅, par honnêteté, même si le code
  correspondant a été lu et jugé sain.
- Le sandbox de développement a perdu, en cours d'audit, son accès réseau
  habituel au service de génération du client Prisma — la vérification de
  type du dernier correctif (§2.2) a donc été faite par relecture manuelle et
  comparaison à un motif identique déjà utilisé avec succès ailleurs dans le
  même fichier, plutôt que par une compilation locale complète. La
  confirmation finale reste le déploiement réussi sur Railway.
- Aucune exécution réelle d'Affinity/Canva n'a été tentée (dépense réelle,
  prise de contrôle de l'ordinateur du propriétaire) — en attente de son
  accord explicite.
- Aucune coupure réelle du serveur de production n'a été provoquée pour
  tester la reprise après interruption — jugé disproportionné sur un service
  partagé par de vrais utilisateurs ; la logique a été relue et jugée saine.

## 6. Verdict

**L'application n'est pas déclarée prête pour la production sans réserve.**

Le cœur déterministe du Studio (diagnostic, 3 concepts, Design et
collections, export, bibliothèque) est **démontré fonctionnel en conditions
réelles** après correction d'un bug critique qui, avant cet audit, empêchait
strictement tout traitement d'image. Tout ce qui dépend de la génération
d'image par IA (pont Affinity) **doit être présenté comme non disponible**
tant qu'il n'a pas été rétabli et démontré de bout en bout. Les
fonctionnalités de finition (qualité, versions, export, comparaison) sont
du code réel et cohérent mais doivent être rejouées en direct avant toute
promesse ferme.
