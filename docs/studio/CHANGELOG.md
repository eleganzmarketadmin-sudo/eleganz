# Journal des versions — Studio Créatif IA

Tous les incréments de ce module ont été livrés le même jour (19 décembre
2026), dans l'ordre ci-dessous. Chaque ligne correspond à un commit réel,
déployé et vérifié vert sur les deux services Railway
(`astonishing-amazement - eleganz` et `astonishing-amazement - eleganz-api`)
avant de passer au suivant.

| Commit | Contenu |
|---|---|
| `3572018` | Premier incrément : chaîne verticale de base — `StudioProject`/`StudioPhoto`/`StudioConcept`, `StudioModule`, moteur de retouche déterministe (`recettes.ts`, 3 concepts par photo), `StudioWorkspace.tsx` partagé entre les deux accès. |
| `131a260` | Correction d'un crash au démarrage Railway (`StudioModule` n'importait pas `ShopsModule`, nécessaire à `JwtAuthGuard`). |
| `16249e0` | Backend du pont Affinity : `AffinityBridgeJob`, `affinity-scripts.ts` (5 recettes prédéfinies), endpoints de création/liste/prise en charge/clôture des jobs. |
| `f38769f` | Interface « Pont Affinity » dans `StudioWorkspace.tsx` : demande d'opération, suivi de statut, import du résultat, signalement d'échec. |
| `3f7f3ae` | Bouton « Copier mon jeton pour l'agent-pont » — permet à l'agent planifié de s'authentifier sans que l'assistant ne gère jamais le mot de passe du propriétaire. |
| `d638f46` | File de traitement asynchrone (`StudioProcessingService`, lot jusqu'à 15 photos, reprise automatique) et grille qualité à 100 points (`qualite.ts`, 2 critères automatiques + 8 critères humains). |

Hors dépôt, également le 19 décembre 2026 : création de la tâche planifiée du
pont Affinity (`trig_01XFxX2gzcX6DmerBgFXTcc7`) et un test manuel réussi de
connectivité (voir TEST_REPORT.md).

## Licences des dépendances utilisées par ce module

| Dépendance | Licence | Usage |
|---|---|---|
| `sharp` (libvips) | Apache-2.0 (binaire libvips sous LGPL-2.1+) | Moteur de retouche déterministe (`recettes.ts`, `qualite.ts`). |
| `@nestjs/schedule` | MIT | `@Interval`/`@Cron` pour le worker asynchrone et les tâches cron existantes. |
| `class-validator` | MIT | Validation des DTO du module. |
| Affinity (logiciel) | Licence commerciale, déjà possédée par le propriétaire | Retouche manuelle et opérations IA Canva, pilotées via le pont. |
| Canva (abonnement) | Abonnement commercial, déjà actif sur le compte du propriétaire | Opérations IA (génération, édition générative, suppression de fond, sélection de sujet). |

Aucune nouvelle dépendance à licence restrictive (copyleft fort type
AGPL) n'a été introduite par ce module.
