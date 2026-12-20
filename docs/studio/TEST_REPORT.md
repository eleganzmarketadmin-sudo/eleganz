# Rapport de test — Studio Créatif IA

> **Mise à jour du 19 décembre 2026** : un audit indépendant complet,
> commandé explicitement par le propriétaire (« AUDIT FINAL ET RECETTE DE
> L'APPLICATION »), a depuis testé l'application en conditions réelles
> (compte réel, corpus de 10 photos, contre la production). Il a trouvé et
> corrigé un bug critique qui rendait tout traitement d'image impossible en
> production, puis a confirmé en direct qu'un lot de 10 photos produit bien
> 30 créations. Ce nouvel audit **remplace** plusieurs constats « non vérifié »
> ci-dessous, désormais obsolètes. Voir **`AUDIT_INDEPENDANT_20261219.md`**
> pour le rapport complet et à jour — ce document-ci est conservé tel quel
> comme trace historique de l'état avant cet audit.

Conformément au cahier des charges (« Ne déclare pas la version opérationnelle
avant démonstration sur la machine réelle et exposition des limites »), ce
document distingue strictement ce qui a été **réellement vérifié** de ce qui
ne l'a **pas** été. Aucune case cochée sans preuve reproductible.

## Ce qui a été vérifié

| Vérification | Méthode | Résultat |
|---|---|---|
| Compilation TypeScript, API | `pnpm --filter @eleganz/api exec tsc --noEmit`, comparé avant/après chaque incrément (`git stash`) | Aucune nouvelle erreur en dehors du bruit connu « Property 'X' does not exist on type 'PrismaService' » (client Prisma non généré dans cet environnement). |
| Compilation TypeScript, web | `pnpm --filter @eleganz/web exec tsc --noEmit` | 0 erreur à chaque incrément de ce module. |
| Démarrage en production (API) | `gh api repos/.../commits/<sha>/status` après chaque déploiement | Vert à chaque incrément (confirme que `prisma db push --accept-data-loss --skip-generate` s'exécute sans erreur contre la base réelle, et que `StudioModule` démarre sans erreur d'injection de dépendances). |
| Démarrage en production (web) | idem | Vert à chaque incrément. |
| Pont Affinity — jeton et accès réseau | Déclenchement manuel (`fire_trigger`) de la tâche planifiée avec instruction de ne vérifier que la liste des jobs et l'accès au dossier | `ROUTINE_RUN_STATUS_SUCCEEDED`, ~1 min 50 s, aucune erreur signalée. **Ne prouve que** la connectivité API + jeton + accès dossier — pas le pilotage réel d'Affinity par contrôle d'ordinateur (voir ci-dessous). |
| Schéma Prisma, syntaxe | Relecture manuelle du diff + cohérence avec le style déjà validé (`affinityBridgeJobs` sur `User`) | Cohérent ; `prisma format`/`validate` n'ont pas pu s'exécuter dans cet environnement (hôte `binaries.prisma.sh` bloqué par la configuration réseau du bac à sable — limitation de l'environnement de développement, pas du schéma lui-même). |

## Ce qui n'a PAS été vérifié

- **Aucun test unitaire, d'intégration ou de bout en bout automatisé** n'existe
  pour ce module (`recettes.ts`, `qualite.ts`, `studio.service.ts`,
  `studio-processing.service.ts` n'ont aucun fichier `*.spec.ts`
  correspondant à ce jour). Le cahier des charges exige des « tests
  unitaires, d'intégration et de bout en bout » — gap assumé, à combler
  avant de déclarer ce module pleinement industrialisé.
- **Aucune exécution réelle d'un lot de 10+ photos** n'a été observée de bout
  en bout par l'assistant (pas d'accès à un jeu de vraies photos ni à
  l'interface pour l'observer visuellement). La file asynchrone est vérifiée
  par lecture de code et compilation, pas par une démonstration chronométrée
  réelle (§15 : « Rejouer le workflow, puis vérifier après redémarrage.
  Mesurer temps, taille, consommation et qualité » — non fait).
- **Aucun pilotage réel d'Affinity par contrôle d'ordinateur** (génération
  IA Canva, retouche pro) n'a été observé de bout en bout — seule la partie
  « lire la file d'attente et avoir accès au dossier » a été testée (voir
  ci-dessus). Le comportement réel de l'agent planifié face à l'interface
  d'Affinity (panneau « Studio IA Canva », sélecteurs d'onglets, bouton
  Générer) reste à valider lors d'une prochaine demande réelle.
- **Aucune évaluation visuelle humaine** des 3 concepts générés par
  `recettes.ts` n'a été faite par l'assistant sur de vraies photos de
  produits ELEGANZ — seule la logique de calcul a été relue.
- **Aucune soumission réelle de la grille qualité** (`POST .../qualite`) n'a
  été exercée contre l'API en production — seule la logique de validation et
  de calcul a été vérifiée par lecture de code et compilation.
- **Pas de mesure de performance ou de coût réel** (temps de traitement par
  photo, consommation mémoire/CPU du worker, taille des fichiers générés) —
  voir COST_MODEL.md pour les hypothèses, non des mesures.
- **Pas de test de la reprise après coupure en conditions réelles** (couper
  le serveur en cours de traitement puis vérifier que la photo repasse en
  `IMPORTEE` après 10 minutes) — seule la logique (`recupererPhotosBloquees`)
  a été relue.

## Recommandation

Avant de présenter ce module comme pleinement opérationnel à un client final,
exécuter au minimum : un import réel de 10 photos par le propriétaire, une
vérification visuelle des 3 concepts par photo, une soumission réelle de la
grille qualité par un humain jouant le rôle de « Contrôleur qualité », et un
cycle complet du pont Affinity sur au moins une des 4 opérations
automatisables.
