# Guide d'utilisation — Studio Créatif IA

## Accéder au Studio

Depuis le menu (icône hamburger, visible dans tous les espaces ELEGANZ),
choisissez « Studio Créatif IA ». Deux façons d'y accéder selon votre
situation :

- Depuis votre compte personnel (`/studio`) — vos projets vous appartiennent,
  indépendamment de toute boutique.
- Depuis le panneau Gestion d'une boutique (`/studio-gestion`) — vos projets
  appartiennent à la boutique, visibles par les autres membres autorisés.

## 1. Créer un projet

Donnez un nom à votre projet (ex. « Collection été »), cliquez sur « Créer ».
Il apparaît dans la liste à gauche.

## 2. Importer des photos

Ouvrez votre projet, cliquez sur « Importer des photos » (jusqu'à 15 à la
fois, formats JPEG, PNG ou WebP uniquement). Chaque photo passe par les
statuts suivants, visibles à l'écran :

1. **En file d'attente** — la photo est reçue, en attente de traitement.
2. **Traitement en cours** — l'analyse et les 3 retouches sont en cours.
3. **Prête** — les 3 concepts sont disponibles.

L'écran se met à jour tout seul : pas besoin de recharger la page.

## 3. Comparer les 3 concepts

Pour chaque photo, vous voyez le diagnostic mesuré (dimensions, exposition,
contraste, netteté) et 3 retouches différentes : Beauté Naturelle, Cinéma
Éditorial, Noir et Blanc Masterpiece. Cliquez sur « Exporter » pour
télécharger le fichier du concept que vous préférez.

## 4. Aller plus loin avec le pont Affinity

Sous chaque photo, le bloc « Pont Affinity » permet de demander une
transformation supplémentaire :

- **Ouvrir pour retouche professionnelle** — un correcteur humain (vous, ou
  la personne qui gère l'ordinateur relié au Studio) ouvre le fichier dans
  Affinity et le termine manuellement. Ce n'est **jamais** automatique.
- **Générer un visuel**, **Éditer un visuel**, **Supprimer l'arrière-plan**,
  **Sélectionner le sujet** — opérations IA Canva, qui peuvent être traitées
  automatiquement si l'ordinateur relié au Studio est allumé et connecté
  (voir INSTALLATION.md pour la mise en place).

Après avoir demandé une opération, suivez son statut dans la liste : en
attente → en cours → terminé (avec un lien vers le résultat) ou échec (avec
le message d'erreur réel).

## 5. Remplir la grille qualité

Sous chaque concept, un badge indique « Grille qualité à compléter » ou, une
fois remplie, un score sur 100 avec un verdict (candidat premium, correction
ciblée, reprise, ou rejet). Cliquez dessus pour l'ouvrir :

- Deux critères (netteté, export) sont déjà remplis automatiquement.
- Complétez les 8 critères restants en les notant sur leur barème (visible à
  côté de chacun).
- Cochez « Défaut critique » si le concept présente un problème grave
  (visage dénaturé, fichier corrompu, montage manifeste) — le verdict devient
  automatiquement « Rejet », même si le score calculé est élevé.
- Cliquez sur « Enregistrer la grille ».

**Un score élevé n'est jamais une garantie absolue** — c'est un repère pour
vous aider à décider, pas une certification automatique.

## Questions fréquentes

**Pourquoi ma photo reste-t-elle longtemps « en file d'attente » ?**
Le traitement se fait par petits groupes (2 photos à la fois) pour ne pas
surcharger le serveur. Avec un gros lot, patientez quelques minutes.

**Le pont Affinity ne répond pas / une demande reste « en attente » des
heures.**
Vérifiez que l'ordinateur relié au Studio est allumé, connecté, et que la
tâche planifiée correspondante n'a pas expiré (le jeton d'accès dure 7
jours) — voir INSTALLATION.md ou contactez la personne qui gère cette mise
en place.

**Puis-je importer une photo au format RAW ou un fichier Affinity natif ?**
Pas pour l'instant — voir CAPABILITIES.md pour la liste exacte des formats
pris en charge.
