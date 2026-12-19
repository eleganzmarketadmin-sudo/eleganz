# Maintenance — Studio Créatif IA

## File de traitement asynchrone

`StudioProcessingService.tick()` tourne toutes les 5 secondes dans le
processus `apps/api` (pas de service séparé). À chaque tick :

1. Récupération des photos bloquées en `EN_PRODUCTION` depuis plus de
   10 minutes → remises en `IMPORTEE`.
2. Réclamation d'au plus 2 photos `IMPORTEE` (les plus anciennes d'abord).
3. Traitement de chaque photo réclamée.

**Logs à surveiller** (préfixes dans les journaux Railway du service API) :

- `STUDIO_WORKER_RECUPERATION` — une ou plusieurs photos ont été remises en
  file après blocage (signe possible d'un redémarrage ou d'un crash pendant
  le traitement — à surveiller si fréquent).
- `STUDIO_WORKER_ECHEC photo=<id> <message>` — une photo est passée en
  `ECHEC` avec le message réel (visible aussi dans l'interface).
- `STUDIO_WORKER_ERREUR_TICK` — erreur inattendue dans le tick lui-même
  (jamais censé arriver en fonctionnement normal ; à investiguer si présent).

**Si des photos restent bloquées plus de 10 minutes sans jamais être
reprises** : vérifier que le service API tourne (pas en crash-loop) — le
worker ne peut agir que si le processus est vivant.

## Pont Affinity — renouvellement du jeton

Le jeton embarqué dans la tâche planifiée expire après 7 jours (voir
`auth.module.ts`). Sans renouvellement, la tâche échoue avec une erreur
d'authentification et **s'arrête proprement** (le pont est conçu pour
signaler l'échec, jamais pour improviser une autre action). Procédure de
renouvellement : voir INSTALLATION.md, section « Renouveler le jeton ».

Bonne pratique : renouveler le jeton tous les 5-6 jours plutôt que d'attendre
l'expiration, pour éviter toute interruption du traitement automatique des
jobs IA Canva.

## Ajouter une nouvelle recette Affinity

1. Ajouter l'entrée dans `apps/api/src/studio/affinity-scripts.ts`
   (`RECETTES_AFFINITY`) — jamais un `scriptId` libre accepté côté client.
2. Si l'opération doit apparaître dans l'interface, ajouter l'entrée
   correspondante dans `RECETTES_AFFINITY_UI` (`StudioWorkspace.tsx`) et les
   clés i18n `studio_affinity*` (fr + en).
3. Décider si l'opération doit être automatisable de bout en bout par l'agent
   planifié ou rester manuelle par conception (comme `RETOUCHE_PRO`) — mettre
   à jour le texte de la tâche planifiée en conséquence (voir ARCHITECTURE.md).

## Modifier la grille qualité

Toute modification de `CRITERES_QUALITE` (`qualite.ts`) doit conserver une
somme de points égale à 100 — le fichier lève une erreur au démarrage du
serveur sinon. Si un critère change de nature (automatique ↔ humain),
vérifier `calculerSousScoresAutomatiques` en conséquence.

## Diagnostiquer un déploiement en échec touchant ce module

1. `gh api repos/eleganzmarketadmin-sudo/eleganz/commits/<sha>/status` —
   confirme si le déploiement a réussi ou échoué, pour chacun des deux
   services Railway.
2. Si échec, utiliser l'outil de diagnostic Railway
   (`get-deployment-diagnosis`) avec l'ID du déploiement en question.
3. Cause déjà rencontrée sur ce module : un module NestJS (`StudioModule`)
   utilisant un garde (`JwtAuthGuard`/`ShopMembershipGuard`) sans importer le
   module qui fournit ses dépendances — voir le commentaire d'en-tête de
   `studio.module.ts`.

## Vérifier une modification de ce module avant de la déployer

Voir CLAUDE.md, section « Comment vérifier un changement sur ce module » —
`tsc --noEmit` en diff avant/après, jamais une exigence de zéro erreur
absolue dans un environnement où le client Prisma n'est pas généré.
