# Installation et récupération — Studio Créatif IA

## Variables d'environnement requises (`apps/api`)

| Variable | Rôle |
|---|---|
| `DATABASE_URL` | Connexion PostgreSQL (schéma partagé `packages/database/prisma/schema.prisma`). |
| `JWT_SECRET` | Signature des jetons d'authentification — **obligatoire en production** (`auth.module.ts` refuse de démarrer sans elle en production). |
| `R2_ACCOUNT_ID` | Compte de stockage objet compatible S3. |
| `R2_ACCESS_KEY_ID` | Clé d'accès au stockage. |
| `R2_SECRET_ACCESS_KEY` | Secret d'accès au stockage. |
| `R2_BUCKET` | Bucket utilisé pour les originaux, previews et exports du Studio (partagé avec le reste de la plateforme, préfixe `studio/`). |
| `R2_PUBLIC_BASE_URL` | Base des URLs publiques servies aux clients. |

Sans les variables `R2_*`, le stockage refuse toute opération (« Le stockage
d'images n'est pas encore configuré sur ce serveur (variables R2_* manquantes) »)
— le serveur démarre, mais le Studio est inutilisable.

## Déploiement (Railway, déjà en place)

Le `start` script de `apps/api/package.json` exécute
`prisma db push --accept-data-loss --skip-generate` avant de démarrer —
**le schéma se synchronise automatiquement à chaque déploiement**, sans étape
de migration séparée. Deux services Railway existants reçoivent ce module
sans configuration supplémentaire : `astonishing-amazement - eleganz` (web)
et `astonishing-amazement - eleganz-api` (API).

## Mise en place du pont Affinity (sur l'ordinateur du propriétaire)

Prérequis sur cet ordinateur :

1. Affinity (build « Affinity by Canva » ou supérieur) installé, avec
   l'abonnement Canva actif sur le compte utilisé.
2. L'application Claude desktop installée, connectée au même compte, avec
   l'accès à l'ordinateur (computer use) autorisé.
3. Un compte ELEGANZ (n'importe quel rôle) connecté sur `/studio` ou
   `/studio-gestion`.

Procédure :

1. Ouvrir `/studio` (ou `/studio-gestion`), cliquer sur « Copier mon jeton
   pour l'agent-pont » (bandeau en haut de l'écran).
2. Créer (ou mettre à jour) une tâche planifiée récurrente (toutes les
   heures) dont le texte embarque : l'URL de l'API
   (`https://api.eleganzmarket.com`), le jeton collé à l'étape précédente, et
   les instructions de traitement des jobs `AffinityBridgeJob` (voir
   `ARCHITECTURE.md` pour la logique attendue — `RETOUCHE_PRO` ouvre et
   s'arrête, les 4 autres opérations peuvent être automatisées).
3. Déclarer les dossiers nécessaires (ceux utilisés pour recevoir les
   résultats téléchargés avant import, ex. `Téléchargements`) —
   l'application Claude desktop peut demander une approbation explicite pour
   ces dossiers lors de la première exécution : l'accorder dans les
   paramètres de la tâche si elle le signale.

## Renouveler le jeton (tous les 7 jours)

Le jeton copié est un JWT valable 7 jours (voir `auth.module.ts`) — **ce
n'est pas un secret permanent**. Avant expiration :

1. Se reconnecter sur `/studio` (ou `/studio-gestion`) si nécessaire.
2. Cliquer de nouveau sur « Copier mon jeton pour l'agent-pont ».
3. Mettre à jour le texte de la tâche planifiée avec le nouveau jeton.

Sans renouvellement, la tâche échouera avec une erreur d'authentification
(401) — le pont est conçu pour s'arrêter proprement et signaler l'erreur
plutôt que d'échouer silencieusement (voir MAINTENANCE.md).

## Procédure de récupération

- **Photo bloquée en traitement** : aucune action manuelle nécessaire — le
  worker (`StudioProcessingService`) remet automatiquement en file toute
  photo restée en `EN_PRODUCTION` plus de 10 minutes.
- **Déploiement en échec** : consulter le diagnostic Railway
  (`get-deployment-diagnosis`) — les causes déjà rencontrées sur ce module
  sont documentées dans `ARCHITECTURE.md`/`MAINTENANCE.md` (ex. import de
  module NestJS manquant).
- **Schéma désynchronisé** : redéployer le service API suffit — `prisma db
  push` s'exécute à chaque démarrage.
- **Perte du jeton du pont Affinity** : voir « Renouveler le jeton »
  ci-dessus — aucune donnée n'est perdue, seule la tâche planifiée doit être
  réauthentifiée.

## Ce qui n'est pas automatisé

Il n'existe pas d'installeur packagé (ni Windows, ni macOS) pour l'agent-pont
— la mise en place reste manuelle (création de la tâche planifiée, copie du
jeton). Pas de script de sauvegarde dédié au Studio au-delà de la sauvegarde
générale de la base de données et du bucket R2, si elle existe au niveau de
la plateforme.
