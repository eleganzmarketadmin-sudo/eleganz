# Feuille de route — Studio Créatif IA

Les 8 étapes sont reprises mot pour mot du cahier des charges (§15). Aucun
calendrier ferme n'a été fixé avant audit, conformément à la consigne. État
réel au 19 décembre 2026 — pas d'étape déclarée « terminée » sans preuve
vérifiable (voir TEST_REPORT.md).

| # | Étape | Condition de passage (cahier des charges) | État réel |
|---|---|---|---|
| 0 | Audit | Inventaire, programme d'intégration, photo test, budget ; capacités réelles documentées. | **Fait informellement** au fil de l'engagement (ex. audit live du panneau MCP d'Affinity, 19 déc. 2026) plutôt qu'en un document unique séparé — voir CAPABILITIES.md pour l'inventaire. |
| 1 | Socle | Import, projets, copies originales, base de données, tâches, écran local ; test technique. | **Fait.** `StudioProject`/`StudioPhoto`, upload direct R2, `StudioWorkspace.tsx`. |
| 2 | Chaîne verticale | Trois photos × trois concepts et rendus ; choix, comparaison et export réels. | **Fait.** `recettes.ts` (3 recettes déterministes), export réel par concept. |
| 3 | Affinity | MCP / scripts / macros confirmés, recettes et documents modifiables lorsqu'accessibles. | **Fait, avec une limite assumée** : pas de MCP/script programmable (aucun port exposé par Affinity) — automatisation par contrôle d'ordinateur à la place, voir ARCHITECTURE.md. Recettes versionnées dans `affinity-scripts.ts`. |
| 4 | Moteurs avancés | Décors, détourage, restauration et upscale ; tests de fidélité et performance. | **Partiellement fait.** Détourage et génération de décor passent par l'IA Canva via le pont Affinity (`SUPPRESSION_ARRIERE_PLAN`, `GENERATION_IA_CANVA`, `EDITION_GENERATIVE_IA_CANVA`) — pas de moteur dédié côté ELEGANZ. Restauration/upscale dédiés : **non faits**. |
| 5 | Qualité | Scores justifiés, boucle limitée, incidents, validation et fichiers vérifiés. | **Fait** (19 déc. 2026) — grille à 100 points, voir QUALITY_STANDARDS.md. La « boucle limitée » (re-génération automatique si score bas) n'est **pas** implémentée : un score bas ne déclenche aujourd'hui aucune action automatique, seulement un verdict affiché. |
| 6 | Industrialisation | 10 photos × 3 variantes, reprise, sécurité, coûts, sauvegarde et installation simple. | **Fait pour le traitement et la reprise** (19 déc. 2026) — file asynchrone, lot jusqu'à 15 photos, reprise automatique après coupure. **Sauvegarde et installation simple : non faites** (pas de script de sauvegarde dédié, pas d'installeur packagé — voir INSTALLATION.md pour la procédure manuelle actuelle). |
| 7 | Extension | Collections, fonctionnalités commerciales, accès distant et module vidéo ultérieur, si validés. | **Non commencé.** Nécessite un accord explicite avant d'engager du travail, conformément à la règle « aucun calendrier ferme avant audit ». |

## Ce que « fait » signifie ici

Une étape n'est marquée « fait » que si : le code existe et compile
(`tsc --noEmit`), le déploiement Railway correspondant est vert, et — quand
c'est pertinent — un test réel a été exécuté (ex. le test manuel du pont
Affinity, voir TEST_REPORT.md). Une étape « fait » n'est jamais une garantie
de qualité du résultat visuel — voir le principe directeur du cahier des
charges, rappelé dans CLAUDE.md.
