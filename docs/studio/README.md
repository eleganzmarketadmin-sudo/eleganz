# Studio Créatif IA — démarrage

Module photo professionnel d'ELEGANZ, construit à partir du cahier des charges
« ELEGANZ Creative Studio AI — Prompt Maître V2 » (19 déc. 2026). Ce dossier
(`docs/studio/`) regroupe les 12 documents de livraison exigés par ce cahier
des charges (§15, « Livrables obligatoires »). Il est séparé de `docs/` (qui
documente la plateforme ELEGANZ dans son ensemble) parce que ce module a son
propre cycle de vie, ses propres limites et son propre calendrier.

## Les deux accès

- **Indépendant** : `/studio` (tout compte ELEGANZ connecté, quel que soit son
  espace). Projets avec `shopId: null`.
- **Intégré boutique** : `/studio-gestion` (panneau Gestion, `shopId` renseigné,
  protégé par `ShopMembershipGuard`).

Les deux partagent le même composant React (`StudioWorkspace.tsx`) et la même
logique serveur (`StudioService`) — jamais deux implémentations à maintenir.

## Démarrer en local

1. `pnpm install` à la racine du monorepo.
2. Variables d'environnement requises côté `apps/api` (voir INSTALLATION.md
   pour la liste complète) : `DATABASE_URL`, `JWT_SECRET`, `R2_ACCOUNT_ID`,
   `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`,
   `R2_PUBLIC_BASE_URL`.
3. `pnpm --filter @eleganz/database exec prisma generate` puis
   `prisma db push` (schéma unique partagé, `packages/database/prisma/schema.prisma`).
4. `pnpm --filter @eleganz/api dev` et `pnpm --filter @eleganz/web dev`.
5. Se connecter avec un compte ELEGANZ existant, ouvrir `/studio` ou
   `/studio-gestion` (via le hamburger `ModulesMenu.tsx`).

## Pour aller plus loin

| Document | Contenu |
|---|---|
| `CLAUDE.md` | Règles d'exploitation permanentes pour tout assistant IA travaillant sur ce module. |
| `ARCHITECTURE.md` | Modèles de données, modules NestJS, moteur de retouche, pont Affinity, file asynchrone. |
| `ROADMAP.md` | Les 8 étapes du cahier des charges (§15), ce qui est fait et ce qui ne l'est pas. |
| `CAPABILITIES.md` | Tableau supporté / partiel / manuel / non supporté. |
| `SECURITY.md` | Confidentialité, contrôle d'accès, arbitrages pris et leurs limites. |
| `QUALITY_STANDARDS.md` | La grille qualité à 100 points (§13), barème exact. |
| `TEST_REPORT.md` | Ce qui a été réellement vérifié, et ce qui ne l'a pas été. |
| `COST_MODEL.md` | Coûts engagés, abonnements existants, ce qui n'a PAS été ajouté. |
| `INSTALLATION.md` | Procédure complète de déploiement et de récupération. |
| `USER_GUIDE.md` | Guide d'utilisation, destiné à la personne qui utilise le Studio au quotidien. |
| `MAINTENANCE.md` | Exploitation courante : file asynchrone, renouvellement du jeton du pont Affinity, logs. |
| `CHANGELOG.md` | Journal des versions de ce module (dates, commits, décisions). |

**Avertissement du cahier des charges, répété ici volontairement** : « La cible
est une excellence visuelle professionnelle, pas une garantie automatique de
qualité. » Aucun document de ce dossier ne doit être lu comme une promesse de
résultat — voir CAPABILITIES.md pour ce qui est réellement démontré.
