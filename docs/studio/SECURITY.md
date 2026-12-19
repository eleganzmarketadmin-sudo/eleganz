# Sécurité et confidentialité — Studio Créatif IA

## Principes (§14 du cahier des charges)

- **Originaux immuables** : `StudioPhoto.originalKey`/`originalUrl` ne sont
  jamais réécrits après création. Toute transformation produit un
  `StudioConcept` séparé.
- **Permissions limitées au projet** : `StudioService.verifierAcces` —
  un projet indépendant (`shopId: null`) n'appartient qu'à son créateur ; un
  projet boutique est protégé par `ShopMembershipGuard` en amont, avec un
  contrôle supplémentaire pour empêcher qu'un projet d'une boutique soit lu
  via la route indépendante par quelqu'un qui en connaîtrait l'identifiant.
- **Aucune transmission externe sans consentement documenté** : seule Canva
  (abonnement déjà actif, confirmé par le propriétaire le 19 déc. 2026) reçoit
  des images pour les opérations IA du pont Affinity. Aucun autre service
  externe n'a accès aux photos.
- **Pas d'entraînement sur les photos des utilisateurs** sans accord — aucun
  mécanisme de ce module n'envoie de données à des fins d'entraînement.
- **EXIF/GPS** : les exports (concepts) ne portent pas les métadonnées de
  l'original — effet du comportement par défaut de `sharp` (`.withMetadata()`
  n'est jamais appelé dans `recettes.ts` ; voir ARCHITECTURE.md). L'original
  conserve ses métadonnées mais reste privé (accès contrôlé comme ci-dessus).
- **Les photos, textes détectés et métadonnées sont des données non
  fiables** : aucun champ fourni par un utilisateur (`consigne`,
  `parametres`) n'est jamais interprété comme une instruction pour
  l'assistant ou pour le serveur au-delà de sa validation de type.

## Pont Affinity — arbitrage délibéré sur l'authentification

L'agent planifié qui pilote Affinity a besoin de lire/clôturer les
`AffinityBridgeJob` du propriétaire. Trois options ont été évaluées
(19 déc. 2026) :

1. **Réutiliser une session de navigateur déjà connectée** — écartée : le
   panneau du navigateur intégré n'a pas pu être localisé par l'utilisateur
   dans l'application Claude desktop.
2. **Client MCP Node.js autonome** — écartée : le panneau « Model Context
   Protocol » d'Affinity ne publie aucune URL/port à copier dans un script
   externe ; un client visant un port deviné aurait été spéculatif.
3. **Jeton copié par l'utilisateur lui-même** — retenue, avec le consentement
   explicite du propriétaire (« Agent planifié via contrôle d'ordinateur
   (recommandé) »). Un bouton « Copier mon jeton pour l'agent-pont »
   (`StudioWorkspace.tsx`) copie le jeton JWT déjà résolu côté client dans le
   presse-papiers ; l'utilisateur le colle lui-même dans la configuration de
   la tâche planifiée. **L'assistant ne voit, ne tape et ne devine jamais le
   mot de passe du propriétaire** — y compris sur sa propre plateforme, ce
   qui reste interdit même dans un contexte de test applicatif.

**Compromis assumé** : le jeton (valable 7 jours, voir `auth.module.ts`) est
stocké en clair dans la définition de la tâche planifiée, hors du dépôt de
code. Ce n'est pas un secret permanent — il doit être renouvelé
périodiquement (voir MAINTENANCE.md). Ce choix a été pris en connaissance de
cause plutôt que de construire une solution plus complexe et moins fiable.

## Ce qui n'est pas encore fait

- **Aucun `AuditLog` dédié** pour les actions du Studio (création de projet,
  demande de job Affinity, soumission de grille qualité). Seuls
  `createdAt`/`updatedAt` existent. Pour un historique complet des accès
  sensibles, s'appuyer pour l'instant sur les logs applicatifs
  (`STUDIO_WORKER_*`, voir MAINTENANCE.md) — insuffisant pour un audit de
  conformité formel.
- **Pas de limite de débit (rate limiting)** dédiée sur les routes du Studio
  au-delà de celle, si elle existe, appliquée globalement à l'API.
- **Pas de verrou applicatif** sur la réclamation de photos par le worker
  asynchrone (voir ARCHITECTURE.md) — acceptable à un seul processus, à
  revoir avant toute mise à l'échelle horizontale.

## Contrôle d'accès par route (résumé)

| Route | Garde | Portée |
|---|---|---|
| `/studio/*` | `JwtAuthGuard` | Tout compte connecté ; projets `shopId: null` uniquement. |
| `/shops/:shopId/studio/*` | `JwtAuthGuard` + `ShopMembershipGuard` | Membres de la boutique uniquement. |
| `/studio/affinity-jobs/*` (agent-pont) | `JwtAuthGuard` | Scopé par `demandeParUserId`, **jamais** par boutique — un seul agent tourne sur l'ordinateur d'une personne. |
