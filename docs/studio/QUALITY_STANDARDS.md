# Grille qualité à 100 points — Studio Créatif IA

Reprise mot pour mot du cahier des charges (§13, « ELEGANZ Creative Studio
AI »). Implémentée dans `apps/api/src/studio/qualite.ts`
(`CRITERES_QUALITE`) — ce document ne fait que documenter cette source de
vérité unique, jamais recréer le barème ailleurs.

> « Évalue chaque variante à l'aide d'une grille explicite sur 100 points.
> Les contrôles automatiques vérifient les fichiers et signaux mesurables ;
> l'évaluation artistique reste indicative et doit pouvoir être examinée par
> une personne. Objectif premium : 95/100, **jamais une garantie**. »

## Les 10 critères

| Critère | Points | Contrôle | Rempli par |
|---|---|---|---|
| Fidélité de l'identité | 20 | Comparaison visuelle avec l'original ; traits et zones verrouillées. | 🖐️ Humain |
| Réalisme | 15 | Proportions, raccords, textures, cohérence physique. | 🖐️ Humain |
| Qualité retouche | 15 | Peau naturelle, absence d'artefact, détails. | 🖐️ Humain |
| Lumière/ombres | 10 | Source, direction, tonalité et reflets cohérents. | 🖐️ Humain |
| Composition | 10 | Cadrage, équilibre, perspective, lisibilité. | 🖐️ Humain |
| Colorimétrie | 5 | Harmonie, carnation, profil, hautes/basses lumières. | 🖐️ Humain |
| Netteté/détails | 5 | Résolution exploitable et artefacts. | 🤖 Automatique |
| Intégration décor | 10 | Contours, échelle, transitions, profondeur. | 🖐️ Humain |
| Originalité | 5 | Vraies différences entre concepts. | 🖐️ Humain |
| Export | 5 | Format, résolution, profil, intégrité du fichier. | 🤖 Automatique |

**Total : 100 points.** `qualite.ts` lève une erreur au démarrage du serveur
si la somme s'écarte de 100 — garde-fou contre toute modification accidentelle
du barème.

## Pourquoi seulement 2 critères automatiques (10 points sur 100)

Le cahier des charges distingue explicitement les « fichiers et signaux
mesurables » (contrôle automatique légitime) de « l'évaluation artistique »
(qui « doit pouvoir être examinée par une personne »). La colorimétrie, par
exemple, demande un jugement sur « l'harmonie » et « la carnation » — pas
seulement une mesure de pixels. Inventer un score automatique pour un critère
que le cahier des charges qualifie lui-même d'artistique irait à l'encontre du
document qui définit cette grille. Les 2 critères retenus comme automatiques :

- **Netteté/détails** : comparaison *relative* de la netteté de l'export à
  celle de l'original mesurée par `sharp` (jamais une échelle absolue
  universelle — voir le commentaire sur `DiagnosticPhoto.nettete` dans
  `recettes.ts`). Ratio ≥ 0,85 → 5/5 ; ≥ 0,60 → 3/5 ; en dessous → 0/5.
- **Export** : contrôle d'intégrité réel du fichier exporté (redécodable,
  dimensions cohérentes) — 5/5 si valide, 0/5 si corrompu.

## Seuils de verdict

| Score total | Verdict |
|---|---|
| 95–100 | Candidat premium |
| 85–94 | Correction ciblée |
| 70–84 | Reprise |
| < 70 | Rejet |

**Défaut critique** : si signalé (visage dénaturé, fichier corrompu, montage
manifeste, atteinte à la confidentialité), le verdict est **toujours**
`REJET`, quel que soit le score total — ce champ (`qualiteDefautCritique`) est
distinct du calcul du score pour que ce blocage reste visible et vérifiable
même si les critères sont modifiés ensuite.

## Où c'est utilisé

- Calcul initial : `StudioProcessingService.traiterUnePhoto` (à la création de
  chaque concept).
- Soumission humaine : `POST /studio/concepts/:conceptId/qualite` et
  `POST /shops/:shopId/studio/concepts/:conceptId/qualite` — toujours
  recalculé côté serveur, jamais un total envoyé par le client.
- Affichage : `GrilleQualiteConcept` (`StudioWorkspace.tsx`), sous chaque
  concept — badge replié (total/verdict, ou « à compléter »), détail des 10
  critères au clic.

## Ce qui n'est pas fait

Aucune « boucle limitée » (§15, étape 5) : un score bas ou un verdict
`REJET` n'entraîne aujourd'hui aucune re-génération ni aucune action
automatique — seulement un affichage. Une personne doit décider manuellement
de reprendre, retoucher via le pont Affinity, ou rejeter le concept.
