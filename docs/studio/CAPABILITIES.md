# Capacités réelles — Studio Créatif IA

Tableau demandé par le cahier des charges (§15 : « un tableau supporté /
partiel / manuel / non supporté »). Mis à jour au 19 décembre 2026.

| Légende | Signification |
|---|---|
| ✅ Supporté | Testé, en production, sans étape manuelle. |
| 🟡 Partiel | Fonctionne mais avec une limite documentée ci-dessous. |
| 🖐️ Manuel | Nécessite une action humaine par conception, pas une limite temporaire. |
| ❌ Non supporté | Pas implémenté. |

## Import et formats

| Capacité | État | Détail |
|---|---|---|
| Import JPEG/PNG/WebP | ✅ Supporté | `RequestPhotoUploadDto`/`CreateStudioPhotoDto`. |
| Import TIFF/HEIC/RAW/DNG/PSD/Affinity natif | ❌ Non supporté | `sharp`/libvips ne les décode pas de façon fiable sans compilation avec support RAW, non garantie sur l'environnement de déploiement (voir commentaire `request-photo-upload.dto.ts`). |
| Import par lot | 🟡 Partiel | Jusqu'à 15 photos par import (`MAX_PHOTOS_PAR_IMPORT`) ; au-delà, relancer un import pour le reste. |
| Export JPEG | ✅ Supporté | `mozjpeg`, qualité 92. |
| Export PNG/WebP/TIFF/PDF, formats d'impression (DPI, profil ICC) | ❌ Non supporté | Pas implémenté dans ce moteur. |

## Traitement

| Capacité | État | Détail |
|---|---|---|
| Diagnostic mesuré (dimensions, exposition, contraste, netteté, entropie, couleur dominante) | ✅ Supporté | `analyserPhoto`, basé sur les statistiques réelles `sharp`. |
| 3 retouches déterministes par photo | ✅ Supporté | Beauté Naturelle, Cinéma Éditorial, Noir et Blanc Masterpiece. |
| Génération d'image par IA (visuel entièrement nouveau) | 🖐️ Manuel | Passe par le pont Affinity → IA Canva ; nécessite que la tâche planifiée tourne sur l'ordinateur du propriétaire. |
| Retouche professionnelle fine (Affinity) | 🖐️ Manuel par conception | `RETOUCHE_PRO` ouvre le fichier et s'arrête ; jamais terminé automatiquement (voir CLAUDE.md, point 9 du cahier des charges sur le contrôle humain). |
| Suppression de fond / édition générative / sélection de sujet (IA Canva) | 🟡 Partiel | Automatisable de bout en bout **si** la tâche planifiée du pont Affinity tourne ; sinon reste manuel. |
| Restauration / upscale dédiés | ❌ Non supporté | Pas de moteur dédié côté ELEGANZ ; dépend entièrement des fonctions déjà présentes dans Affinity/Canva, non orchestrées ici. |
| Traitement par lot de 10+ photos sans blocage de l'interface | ✅ Supporté | File asynchrone (`StudioProcessingService`), concurrence de 2, reprise automatique après coupure. |

## Qualité

| Capacité | État | Détail |
|---|---|---|
| Grille à 100 points, structure et barème | ✅ Supporté | `qualite.ts`, voir QUALITY_STANDARDS.md. |
| Critères automatiques (export, netteté) | ✅ Supporté | 10 points sur 100, signaux mesurables uniquement. |
| Critères artistiques (fidélité, réalisme, retouche, lumière, composition, colorimétrie, décor, originalité) | 🖐️ Manuel par conception | 90 points sur 100 — le cahier des charges exige un jugement humain pour ces critères, jamais un score IA inventé. |
| Blocage automatique sur défaut critique | ✅ Supporté | Un `defautCritique` coché force le verdict `REJET` quel que soit le score. |
| Boucle de correction automatique (re-génération si score bas) | ❌ Non supporté | Un score bas affiche un verdict, ne déclenche aucune action. |

## Sécurité et confidentialité

| Capacité | État | Détail |
|---|---|---|
| Original jamais modifié, stocké séparément de l'export | ✅ Supporté | `originalKey` distinct des clés de concept. |
| EXIF/GPS retirés des exports | ✅ Supporté (effet de bord documenté) | `sharp` ne copie pas les métadonnées par défaut (`.withMetadata()` n'est jamais appelé) — l'original, lui, conserve ses métadonnées et reste privé. |
| Journal d'audit dédié (`AuditLog`) pour les actions du Studio | ❌ Non supporté | `createdAt`/`updatedAt` existent sur chaque table, mais aucune entrée `AuditLog` n'est créée pour les actions du Studio à ce jour — gap documenté, voir SECURITY.md. |
| Transfert externe d'image uniquement avec consentement documenté | ✅ Supporté | Seul Canva (abonnement déjà actif, confirmé par le propriétaire) reçoit des images pour les opérations IA ; aucun autre service externe. |

## Internationalisation

| Capacité | État | Détail |
|---|---|---|
| Interface en français et anglais | ✅ Supporté | Toutes les clés `studio_*` et `studio_affinity*`/`studio_qualite*`. |
| Interface dans les 7 autres langues de la plateforme (es, ar, pt, sw, ln, kg, lu) | 🟡 Partiel | Repli automatique vers le français (`LocaleContext.tsx`), jamais de texte manquant à l'écran, mais pas de traduction dédiée. |

## Multi-tenant

| Capacité | État | Détail |
|---|---|---|
| Isolation projet indépendant / boutique | ✅ Supporté | `verifierAcces`, `ShopMembershipGuard`. |
| File Affinity scopée par personne, jamais par boutique | ✅ Supporté, par conception | Un seul agent-pont tourne sur l'ordinateur d'une personne — voir commentaire `studio.service.ts::listerJobsEnAttente`. |
