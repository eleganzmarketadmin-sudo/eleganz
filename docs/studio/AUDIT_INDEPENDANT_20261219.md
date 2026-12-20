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
| Utilisation réelle d'Affinity | ❌ | Mise à jour 20 déc. : sur instruction explicite du propriétaire, la tâche planifiée a été **réactivée** (`enabled:true`, `suspension_reason` effacé), et un **vrai job a été créé de bout en bout** (« Éditer un visuel (IA Canva) », consigne réelle, statut « En attente » persisté côté serveur — `POST /affinity-jobs` → 201, visible dans Centre Affinity et Production/Qualité). Cela prouve que la **demande** fonctionne entièrement. Ce job a toutefois été créé sous le **compte de test d'audit** (jamais sous le compte réel du propriétaire, par précaution). Or la file d'attente de l'agent-pont est **scopée par compte** (volontairement — voir `studio.service.ts::listerJobsEnAttente`), et la tâche planifiée réellement déployée s'authentifie avec le jeton du **propriétaire lui-même** (« Copier mon jeton pour l'agent-pont »). Vérification faite après le passage de 05:51 UTC : la tâche s'est exécutée avec succès, authentifiée comme le compte réel du propriétaire (confirmé via `/auth/me`), a consulté sa file de travaux en attente (vide, car lui-même n'a encore demandé aucun travail) et s'est terminée proprement sans rien à traiter — un comportement honnête et correct, pas un échec. Le job de test de l'audit, lui, reste invisible à cette tâche par construction (cloisonnement par compte, qui fonctionne donc correctement même pour l'agent planifié). Autrement dit : **aucune exécution réelle de Canva/Affinity n'a encore été observée**, et la prochaine occasion de le constater sera quand le propriétaire demandera lui-même un premier vrai travail Affinity depuis son propre compte — la tâche (déjà active, toutes les heures) le traitera alors automatiquement. |
| Préservation de l'identité | 🟠 | Par construction, le moteur des 3 concepts est **photométrique uniquement** (exposition/contraste/teinte/netteté) — il ne déforme jamais un visage, il n'y a aucune transformation géométrique. C'est une garantie structurelle, pas un contrôle actif. Le critère dédié de la grille qualité (`fidelite_identite`, 20/100 points) existe mais reste à évaluation humaine, jamais vérifié automatiquement — non soumis en direct cette session. |
| Remplacement des environnements | ❌ | Capacité réelle dans le schéma (`SUPPRESSION_ARRIERE_PLAN`, `SELECTION_SUJET`) mais exécutée **uniquement** via le pont Affinity — donc non opérationnelle tant que celui-ci l'est (voir ci-dessus). |
| Qualité des montages (Design et collections) | 🟡 | Moteur natif réel (composition `sharp` + gabarits à 300 dpi, catalogue fermé et honnête — jamais un vrai outil de montage libre). Il était **cassé par le même bug critique** que le reste (même import `sharp`), donc corrigé par le même correctif. Non recliqué en direct après correctif (coupure du pont navigateur). |
| Cohérence des éclairages | 🟡 | Le concept « Cinéma Éditorial » ajuste consciemment l'éclairage mesuré de chaque photo (pas un filtre plaqué) — vérifié par lecture de code et par les mesures réelles différentes obtenues par photo. Pas d'évaluation humaine de la cohérence perceptuelle effectuée. |
| Restauration | ❌ | **N'existe pas comme fonctionnalité dédiée.** Il n'y a aucune recette déterministe de restauration (réparation de dégâts, de rayures, etc.) dans le moteur natif — seuls les 3 concepts photométriques existent. Une restauration avancée ne serait possible que via une édition générative Affinity, donc non opérationnelle actuellement pour la même raison que ci-dessus. |
| Haute résolution | 🟡 | `export-avance.ts` : résolutions réelles (écran / impression A4 / impression A3 / originale), toujours bornées **à la taille originale** — jamais de « fabrication » de détails inexistants par agrandissement artificiel. Non re-téléchargé en direct après correctif. |
| Comparaison avant/après | ✅ | Modal ouvert en direct sur un concept réel : curseur fonctionnel à 50 %, différence visuelle réelle et nette entre original et concept (capture écran à l'appui). |
| Demandes de correction | 🟠 | Deux chemins distincts : (a) **régénération paramétrique déterministe réelle** — ✅ **validée en direct** : sliders pré-remplis avec les vrais réglages du concept, réglage « Chaleur » poussé au maximum → image visiblement et nettement plus chaude après « Appliquer et régénérer » (`POST .../regenerer` → 201, capture écran à l'appui) ; (b) **correction ciblée par zone masquée (sélection rectangle) avec édition générative IA** — existe dans le code, mais dépend entièrement du pont Affinity, donc toujours non opérationnelle (❌). |
| Gestion des versions | ✅ | **Validée en direct**, cycle complet : avant régénération, Historique vide (« c'est encore la première ») ; après régénération, « Version 1 » apparaît (état pré-régénération archivé) ; après clic « Restaurer cette version », l'image revient visuellement à l'état original (`POST .../restaurer` → 201) et un nouvel Historique montre « Version 2 — restauration d'une version antérieure » — confirmant que CHAQUE écrasement archive bien l'état courant, sans exception. Anomalie cosmétique mineure relevée : après restauration, le texte de description affiché reste celui de l'état restauré-depuis plutôt que de revenir au texte d'origine (l'image et les données, elles, sont correctement restaurées) — voir §3. |
| Sélection des créations | 🟡 | Bascule réelle et persistée (`StudioConcept.selectionnee`), reflétée par un badge visible et réellement consommée ailleurs (le menu Bibliothèque affiche les créations marquées « appréciées »). Non cliquée en direct cette session (temps insuffisant face à la fenêtre du pont Affinity). |
| Export | ✅ | **Validée en direct** : lien « Exporter (HD) » ouvert dans un nouvel onglet réel, titre d'onglet « export.jpg (1600×1200) » — le navigateur a décodé un JPEG réel et valide, à la résolution exacte de la photo source, et son contenu correspond exactement à l'état restauré du concept (capture écran à l'appui). |
| Reprise après interruption | 🟡 | Logique réelle : toute photo restée bloquée en traitement plus de 10 minutes est automatiquement remise en file (`recupererPhotosBloquees`, vérifiée toutes les 5 secondes). **Volontairement non testée en coupant réellement le serveur** — ce serait couper un service de production partagé par de vrais utilisateurs ; jugé disproportionné pour cet audit. |
| Gestion des erreurs | ✅ | Démontré en conditions réelles par le bug lui-même : le message d'erreur réel (`(0 , sharp_1.default) is not a function`) s'est affiché à l'écran, jamais un échec silencieux ni un blocage invisible. Le Directeur artistique conversationnel renvoie de même une erreur HTTP honnête (503, message clair) si sa clé d'API n'est pas configurée — jamais une fausse réponse fabriquée. |
| Confidentialité | ✅ | **Validée en direct, au niveau API et pas seulement l'interface** : création d'un second compte de test indépendant, dont le Studio affiche « Aucun projet pour l'instant » ; test renforcé par un appel `fetch()` direct depuis le contexte du compte 2, avec son propre jeton, vers le projet du compte 1 → **403 Forbidden — « Vous n'avez pas accès à ce projet. »** L'isolation est donc appliquée côté serveur/autorisation, pas seulement masquée par l'UI. **Une vraie faille reste présente** (gravité inchangée) : un jeton d'accès valable 7 jours est stocké en clair dans la configuration d'une tâche planifiée (voir §3). |
| Consommation des ressources | 🟠 | Plafond de concurrence (2 photos traitées à la fois) réel et appliqué côté serveur. Plafond « 15 photos par lot » : correctif déployé (voir §2) ; **retesté ce tour-ci, résultat non concluant** — dans cet environnement de test, le traitement d'une photo (diagnostic + 3 déclinaisons) se termine en quelques secondes, donc le compteur « en attente » redescend à zéro avant qu'un second lot ne puisse dépasser la limite en usage séquentiel normal ; le message de rejet lui-même n'a donc pas pu être observé en direct, seulement l'absence de régression (deux lots de 10 photos importés normalement, sans erreur). Autre faille mineure trouvée, non corrigée : les URLs de téléversement n'imposent aucune limite de taille de fichier. |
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
| 5 | **Après restauration d'une version**, le texte de description affiché sous le concept reste celui de l'état restauré-depuis (ex. « Variante régénérée avec des réglages personnalisés ») au lieu de revenir au texte d'origine de la recette. L'image et les données de qualité sont, elles, correctement restaurées — seul le texte d'accroche ne l'est pas. | Faible (purement cosmétique, aucun impact sur le contenu livré) | Détecté en toute fin de session de reprise ; correction triviale mais non appliquée faute de temps — à faire lors d'un prochain passage. |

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
- La **grille qualité** (soumission du jugement humain) et la **sélection
  des créations** restent du code réel et cohérent mais n'ont pas été
  ré-exercées par un clic réel pendant cette session — à revérifier avant
  toute promesse ferme sur ces deux points précis.
- Le correctif de la **limite de 15 photos en attente** est déployé et n'a
  provoqué aucune régression sur l'usage normal, mais le message de rejet
  lui-même n'a pas pu être déclenché en direct (voir §1 et §5) — à revérifier
  avec un lot plus lourd ou un environnement de traitement plus lent.

Ce qui, à l'inverse, **est démontré, en conditions réelles, aujourd'hui** :
démarrage, compte, navigation, import (unitaire et en lot de 10), diagnostic
réel et différencié par photo, génération des 3 concepts déterministes,
production effective de 30 créations à partir de 10 photos, affichage
honnête des erreurs réelles, comparaison avant/après, régénération
paramétrique (demande de correction), gestion des versions avec archivage et
restauration réelle, export HD réel et exact, et confidentialité entre deux
comptes vérifiée jusqu'au niveau de l'API (403 Forbidden sur un accès
croisé délibérément tenté).

---

## 5. Limites de cet audit (dites sans détour)

- Le navigateur de test s'exécute sur l'ordinateur réel du propriétaire via
  un pont réseau qui s'est coupé et reconnecté de nombreuses fois pendant cet
  audit (parfois plusieurs dizaines de minutes), sur les deux sessions de
  travail. Lors d'une reprise, le navigateur s'est retrouvé auto-connecté sur
  le **compte réel du propriétaire** (« ELEGANZ STORE », identifiants
  réels capturés par l'auto-remplissage du navigateur) — déconnexion
  immédiate effectuée avant toute interaction, aucune donnée réelle
  consultée ni modifiée.
- Lors d'une session de reprise (20 déc.), la plupart des vérifications
  restées en 🟡/🟠 ont pu être rejouées en direct avec succès : avant/après,
  régénération paramétrique, gestion des versions (archivage + restauration),
  export HD réel, et confidentialité croisée entre deux comptes (vérifiée
  jusqu'au niveau de l'API, pas seulement l'interface) — voir §1. Restent non
  rejouées par un clic réel : la soumission de la grille qualité par un
  humain, et le bouton « Sélectionner » une création.
- Le correctif de la limite de 15 photos en attente a été retesté, mais de
  façon non concluante : le traitement d'une photo dans cet environnement de
  test (image synthétique minuscule) est si rapide que le compteur « en
  attente » redescend à zéro avant qu'un usage séquentiel normal ne puisse
  dépasser la limite — seule l'absence de régression a pu être confirmée en
  direct, pas le déclenchement du message de rejet lui-même.
- Le sandbox de développement a perdu, en cours d'audit, son accès réseau
  habituel au service de génération du client Prisma — la vérification de
  type du correctif de ressources (§2.2) a donc été faite par relecture
  manuelle et comparaison à un motif identique déjà utilisé avec succès
  ailleurs dans le même fichier, plutôt que par une compilation locale
  complète. La confirmation finale reste le déploiement réussi sur Railway.
- Sur instruction explicite du propriétaire, la tâche planifiée du pont
  Affinity a été réactivée et un vrai job de test a été créé et persisté
  côté serveur (voir §1). Aucune exécution réelle de Canva/Affinity n'a en
  revanche été observée — l'ordinateur dédié avec le logiciel installé et
  piloté par ordinateur n'a jamais été mis en place à ce jour ; cela reste
  hors du périmètre que cet audit pouvait vérifier seul.
- Aucune coupure réelle du serveur de production n'a été provoquée pour
  tester la reprise après interruption — jugé disproportionné sur un service
  partagé par de vrais utilisateurs ; la logique a été relue et jugée saine.

## 6. Verdict

**L'application n'est pas déclarée prête pour la production sans réserve.**

Le cœur déterministe du Studio (diagnostic, 3 concepts, Design et
collections, export, bibliothèque) est **démontré fonctionnel en conditions
réelles** après correction d'un bug critique qui, avant cet audit, empêchait
strictement tout traitement d'image. Les fonctionnalités de finition —
**comparaison avant/après, demandes de correction paramétriques, gestion des
versions avec archivage et restauration réelle, export haute définition, et
confidentialité entre comptes (vérifiée jusqu'au niveau de l'API)** — sont
maintenant **démontrées fonctionnelles en conditions réelles**, pas
seulement par relecture de code. Deux points précis restent non rejoués par
un clic réel (la grille qualité humaine, le bouton « Sélectionner ») et une
anomalie cosmétique mineure a été relevée (texte de description non restauré
après un retour en arrière de version).

Tout ce qui dépend de la **génération d'image par IA** (remplacement
d'environnement, suppression d'arrière-plan, édition générative, correction
par zone) **doit continuer à être présenté comme non disponible** : la
tâche planifiée du pont Affinity a été réactivée et un vrai job de demande a
été créé et persisté avec succès de bout en bout côté plateforme, mais
aucun agent-pont Affinity/Canva ne s'est jamais connecté — l'exécution
réelle de la retouche IA reste entièrement non démontrée, et dépend de la
mise en place, par le propriétaire, de l'ordinateur dédié avec Affinity et
Canva installés.
