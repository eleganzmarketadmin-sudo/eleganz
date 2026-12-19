# Modèle de coûts — Studio Créatif IA

Conformément à CLAUDE.md (règle 3), **aucun** abonnement ni matériel nouveau
n'a été ajouté pour ce module. Ce document liste ce qui est réellement engagé
— pas des projections.

## Coûts déjà engagés, inchangés par ce module

| Poste | Statut | Remarque |
|---|---|---|
| Abonnement Canva | Déjà actif sur le compte du propriétaire, confirmé le 19 déc. 2026 | Ce module **utilise** cet abonnement existant pour les opérations IA (génération, édition générative, suppression de fond, sélection de sujet) — aucun coût marginal direct au-delà de l'usage déjà prévu par l'abonnement. |
| Affinity (licence logicielle) | Déjà installé et sous licence sur l'ordinateur du propriétaire | Build « Affinity by Canva » 5118, confirmé par audit direct. |
| Hébergement Railway (2 services : `eleganz` et `eleganz-api`) | Déjà existant pour toute la plateforme | Ce module tourne dans les services existants, sans service Railway dédié. |
| Stockage objet R2 | Déjà existant (`R2_BUCKET` partagé) | Les photos/concepts du Studio ajoutent un volume incrémental au bucket partagé — pas un nouveau contrat de stockage. |

## Coûts marginaux introduits par ce module (compute, pas financiers)

| Poste | Estimation | Base |
|---|---|---|
| Traitement sharp/libvips (diagnostic + 3 recettes) | Calcul local, CPU uniquement — pas d'appel à un service payant par photo | Aucune API image externe utilisée dans `recettes.ts`. |
| Worker asynchrone (`StudioProcessingService.tick`) | Un tick toutes les 5 secondes, travail réel uniquement s'il y a des photos `IMPORTEE`/`EN_PRODUCTION` à traiter ou à récupérer | Charge CPU marginale en l'absence de photos en attente (deux requêtes `findMany`/`updateMany` vides). |
| Stockage par photo | 1 original + 3 previews + 3 exports par photo | Taille réelle non mesurée (voir TEST_REPORT.md) — dépend des dimensions des photos importées. |
| Appels IA Canva (via le pont Affinity) | Comptés dans le quota de l'abonnement Canva existant, pas facturés séparément par ce module | Le nombre d'appels dépend de l'usage réel, non plafonné côté ELEGANZ à ce jour. |

## Ce qui n'est délibérément pas fait (et pourquoi)

- **Aucune API image générative tierce payante** (type service cloud de
  génération d'image à l'appel) n'a été intégrée — le cahier des charges
  interdit tout nouvel abonnement sans accord, et l'abonnement Canva déjà
  actif couvre ce besoin.
- **Aucun plafond de coût automatique** (ex. couper le pont Affinity après N
  appels par jour) n'est implémenté — si l'abonnement Canva a ses propres
  limites, elles s'appliquent côté Canva, pas côté ELEGANZ.
- **Pas de suivi de coût par projet ou par boutique** dans la base de
  données — contrairement à d'autres modules de la plateforme (`AiCredits`
  pour d'autres fonctionnalités), le Studio Créatif IA ne débite aucun crédit
  interne aujourd'hui.

## Recommandation avant mise à l'échelle

Si l'usage du pont Affinity devient significatif, mesurer réellement la
consommation du quota Canva (le modèle ci-dessus est qualitatif, pas une
mesure) avant d'envisager un suivi de coût interne par projet/boutique.
