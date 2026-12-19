# Architecture — Studio Créatif IA

## Vue d'ensemble

```
apps/api/src/studio/
  studio.module.ts              module NestJS (StudioService + StudioProcessingService)
  studio.controller.ts          StudioController (/studio) + ShopStudioController (/shops/:shopId/studio)
  studio.service.ts             logique métier (projets, photos, jobs Affinity, grille qualité)
  studio-processing.service.ts  worker asynchrone (@Interval, voir "File de traitement")
  recettes.ts                   moteur de retouche déterministe (sharp/libvips)
  qualite.ts                    grille qualité à 100 points
  affinity-scripts.ts           recettes Affinity prédéfinies (liste fermée)
  dto/                          validation des entrées

apps/web/app/components/studio/
  StudioWorkspace.tsx           composant partagé par les deux accès
  StudioWorkspace.module.css

apps/web/app/studio/page.tsx            accès indépendant
apps/web/app/(gestion)/studio-gestion/page.tsx   accès intégré boutique

packages/database/prisma/schema.prisma  modèles StudioProject / StudioPhoto /
                                         StudioConcept / AffinityBridgeJob
```

## Modèle de données

- **StudioProject** (`userId`, `shopId?`) — un projet appartient à un compte,
  ou à une boutique si `shopId` est renseigné.
- **StudioPhoto** (`statut: IMPORTEE → EN_PRODUCTION → PRETE | ECHEC`) —
  l'original est stocké tel quel (`originalKey`/`originalUrl`), jamais modifié.
- **StudioConcept** (3 par photo, codes A/B/C) — une transformation
  photométrique réelle et sa grille qualité (`qualiteCriteres`, `qualiteTotal`,
  `qualiteVerdict`).
- **AffinityBridgeJob** — file d'attente de travaux pour le pont Affinity
  (voir plus bas), scopée par `demandeParUserId`, jamais par boutique.

## Moteur de retouche déterministe (`recettes.ts`)

Aucune IA générative dans ce moteur : chaque concept est une transformation
**mesurée** (niveaux, contraste, balance des couleurs, netteté) calculée à
partir d'un diagnostic réel de la photo (`analyserPhoto`, via les statistiques
`sharp`/libvips — luminance, écart-type, netteté relative, entropie, couleur
dominante). Trois recettes fixes : Beauté Naturelle, Cinéma Éditorial, Noir et
Blanc Masterpiece (`genererTroisConcepts`). Choix délibéré (§7.E/§10 du cahier
des charges) : « pas 60 filtres uniformes », et Affinity/les moteurs génératifs
restent les étapes suivantes de la feuille de route — jamais simulés ici tant
qu'ils ne sont pas réellement intégrés.

## File de traitement asynchrone (`studio-processing.service.ts`, 19 déc. 2026)

Avant cet incrément, `ajouterPhoto()` traitait l'image **dans la requête
HTTP** — viable pour 1-3 photos, pas pour un lot de dix (§15, étape 6). Le
traitement tourne maintenant en tâche de fond :

- `ajouterPhoto()` crée la ligne `StudioPhoto` en statut `IMPORTEE` et répond
  immédiatement.
- `StudioProcessingService.tick()` (`@Interval(5000)`, `@nestjs/schedule` —
  même convention que `cron/cron-jobs.service.ts`, pas de nouvelle dépendance
  Redis/BullMQ) :
  1. récupère les photos bloquées en `EN_PRODUCTION` depuis plus de 10 minutes
     (reprise après coupure ou redémarrage) ;
  2. réclame jusqu'à 2 photos `IMPORTEE` à la fois (`updateMany` conditionnel —
     limite de concurrence volontaire, §12 du cahier des charges) ;
  3. traite chaque photo (diagnostic + 3 recettes + grille qualité
     automatique) et la fait passer à `PRETE` ou `ECHEC` avec le message
     d'erreur réel.

**Limite connue** : la réclamation conditionnelle (SELECT puis UPDATE) n'est
pas verrouillée au niveau base — sûre avec un seul processus Railway (le cas
actuel), à revoir avec un verrou applicatif (`SELECT ... FOR UPDATE SKIP
LOCKED`) avant toute mise à l'échelle horizontale. Documenté dans le code
(`studio-processing.service.ts`, en-tête).

## Pont Affinity (19 déc. 2026, §9 et étape 3 de la feuille de route)

Affinity (build « Affinity by Canva » 5118) expose un serveur MCP **local**,
sur l'ordinateur du propriétaire — injoignable depuis Railway (cloud). Le
pont fonctionne ainsi :

1. L'utilisateur demande une opération (`POST photos/:photoId/affinity-jobs`,
   un des 5 `scriptId` prédéfinis dans `affinity-scripts.ts`) → ligne
   `AffinityBridgeJob` en statut `EN_ATTENTE`.
2. Une **tâche planifiée** (hors dépôt, créée côté plateforme d'automatisation,
   voir INSTALLATION.md) tourne toutes les heures sur l'ordinateur du
   propriétaire, pilote Affinity par **contrôle d'ordinateur** (jamais de
   client MCP Node.js spéculatif — le panneau « Model Context Protocol »
   d'Affinity n'expose aucune URL/port à copier dans un script externe,
   confirmé par inspection directe le 19 déc. 2026).
3. Authentification : la tâche planifiée porte un jeton JWT que
   l'**utilisateur lui-même** copie depuis le bouton « Copier mon jeton pour
   l'agent-pont » (`StudioWorkspace.tsx`) — l'assistant ne se connecte jamais
   à la place du propriétaire, même sur sa propre plateforme. Voir
   SECURITY.md pour les arbitrages et limites de ce choix.
4. `RETOUCHE_PRO` n'est **jamais** terminé automatiquement — l'agent ouvre le
   fichier dans Affinity et s'arrête, un humain termine. Les 4 autres
   opérations (génération/édition/suppression de fond/sélection de sujet via
   IA Canva) peuvent être automatisées de bout en bout.

## Grille qualité (§13, voir QUALITY_STANDARDS.md pour le détail complet)

Calculée pour chaque concept à sa création (2 critères automatiques sur 10,
10 points sur 100) puis complétée par un humain via
`POST concepts/:conceptId/qualite`. Total et verdict **toujours** recalculés
côté serveur (`qualite.ts::calculerTotalEtVerdict`), jamais acceptés du
client.

## Pourquoi un seul composant pour deux accès

`StudioWorkspace.tsx` reçoit `apiBase`/`fetcher`/`uploaderFichier`/`obtenirJeton`
en props — le code métier et l'interface restent identiques entre `/studio` et
`/studio-gestion` ; seul le client HTTP (jeton, préfixe de route) change. Évite
deux implémentations à maintenir en parallèle.
