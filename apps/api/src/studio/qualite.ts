import type { Sharp } from "sharp";
import sharp from "sharp";
import type { DiagnosticPhoto } from "./recettes";

/**
 * Grille qualité à 100 points — étape 5 "Qualité" du cahier des charges
 * "ELEGANZ Creative Studio AI" (§13, 19 déc. 2026) : "Évalue chaque variante
 * à l'aide d'une grille explicite sur 100 points. Les contrôles automatiques
 * vérifient les fichiers et signaux mesurables; l'évaluation artistique
 * reste indicative et doit pouvoir être examinée par une personne. Objectif
 * premium : 95/100, jamais une garantie."
 *
 * Les 10 critères et leur barème sont repris MOT POUR MOT du cahier des
 * charges (tableau §13) — ne jamais inventer un barème différent ici.
 * `automatique: true` marque les 2 seuls critères que ce code remplit tout
 * seul (Netteté/détails, Export — 10 points sur 100), parce que ce sont les
 * deux seuls à être de vrais "fichiers et signaux mesurables" avec les
 * données dont nous disposons aujourd'hui (voir calculerSousScoresAutomat-
 * iques ci-dessous). Les 8 autres (dont la Colorimétrie — "harmonie,
 * carnation" exige un jugement visuel, pas seulement un signal mesurable)
 * restent volontairement à `null` : un "Contrôleur qualité" humain (rôle
 * explicitement prévu au §4 du cahier des charges, poste 15) les remplit
 * via l'écran du Studio. Inventer un score automatique pour un critère
 * artistique irait à l'encontre du cahier des charges lui-même.
 */
export type CleCritereQualite =
  | "fidelite_identite"
  | "realisme"
  | "qualite_retouche"
  | "lumiere_ombres"
  | "composition"
  | "colorimetrie"
  | "nettete_details"
  | "integration_decor"
  | "originalite"
  | "export";

export interface DefinitionCritereQualite {
  cle: CleCritereQualite;
  libelle: string;
  pointsMax: number;
  automatique: boolean;
}

export interface CritereQualite extends DefinitionCritereQualite {
  pointsObtenus: number | null;
  commentaire: string | null;
}

export const CRITERES_QUALITE: DefinitionCritereQualite[] = [
  { cle: "fidelite_identite", libelle: "Fidélité de l'identité", pointsMax: 20, automatique: false },
  { cle: "realisme", libelle: "Réalisme", pointsMax: 15, automatique: false },
  { cle: "qualite_retouche", libelle: "Qualité retouche", pointsMax: 15, automatique: false },
  { cle: "lumiere_ombres", libelle: "Lumière/ombres", pointsMax: 10, automatique: false },
  { cle: "composition", libelle: "Composition", pointsMax: 10, automatique: false },
  { cle: "colorimetrie", libelle: "Colorimétrie", pointsMax: 5, automatique: false },
  { cle: "nettete_details", libelle: "Netteté/détails", pointsMax: 5, automatique: true },
  { cle: "integration_decor", libelle: "Intégration décor", pointsMax: 10, automatique: false },
  { cle: "originalite", libelle: "Originalité", pointsMax: 5, automatique: false },
  { cle: "export", libelle: "Export", pointsMax: 5, automatique: true },
];

const SOMME_POINTS_MAX = CRITERES_QUALITE.reduce((s, c) => s + c.pointsMax, 0);
if (SOMME_POINTS_MAX !== 100) {
  // Garde-fou de développement : si quelqu'un modifie CRITERES_QUALITE sans
  // respecter le barème du §13, on le découvre tout de suite au démarrage
  // plutôt que dans une grille silencieusement fausse.
  throw new Error(`CRITERES_QUALITE doit totaliser 100 points (actuellement ${SOMME_POINTS_MAX}).`);
}

export function construireGrilleInitiale(): CritereQualite[] {
  return CRITERES_QUALITE.map((def) => ({ ...def, pointsObtenus: null, commentaire: null }));
}

/**
 * Remplit UNIQUEMENT les 2 critères automatiques (nettete_details, export)
 * — jamais les 8 autres. Appelé une seule fois, à la création du concept
 * (studio-processing.service.ts), à partir de données déjà calculées dans
 * le même traitement (aucun redécodage superflu de l'image).
 *
 * nettete_details : comparaison RELATIVE de la netteté de l'export à celle
 * de l'original (voir le commentaire sur DiagnosticPhoto.nettete dans
 * recettes.ts — cette mesure "sert uniquement à comparer CETTE photo à
 * elle-même", jamais comme score absolu universel). Un export sensiblement
 * MOINS net que l'original signale un flou destructif (sur-lissage) ; un
 * export aussi net ou plus net est noté au maximum.
 *
 * export : contrôle d'intégrité fichier réel — le buffer exporté se
 * redécode, a des dimensions cohérentes et un format exploitable. Ce n'est
 * PAS une relecture décorative : si le fichier exporté est corrompu, ce
 * critère doit tomber à 0 même si tout le reste semble correct, cohérent
 * avec "fichier corrompu" cité au §13 comme défaut critique.
 */
export async function calculerSousScoresAutomatiques(
  diagnosticOriginal: DiagnosticPhoto,
  exportBuffer: Buffer,
): Promise<Pick<Record<CleCritereQualite, { points: number; commentaire: string }>, "nettete_details" | "export">> {
  const pointsMaxNettete = CRITERES_QUALITE.find((c) => c.cle === "nettete_details")!.pointsMax;
  const pointsMaxExport = CRITERES_QUALITE.find((c) => c.cle === "export")!.pointsMax;

  let resultatExport: { points: number; commentaire: string };
  let imagePourNettete: Sharp | null = null;
  try {
    imagePourNettete = sharp(exportBuffer, { failOn: "none" });
    const metadata = await imagePourNettete.metadata();
    if (!metadata.width || !metadata.height || metadata.width < 32 || metadata.height < 32) {
      resultatExport = { points: 0, commentaire: "Fichier exporté illisible ou dimensions anormales." };
    } else {
      resultatExport = {
        points: pointsMaxExport,
        commentaire: `Fichier exporté valide (${metadata.width}×${metadata.height}px, ${metadata.format}).`,
      };
    }
  } catch {
    resultatExport = { points: 0, commentaire: "Fichier exporté illisible (contrôle d'intégrité automatique)." };
  }

  let resultatNettete: { points: number; commentaire: string };
  try {
    const statsExport = await sharp(exportBuffer, { failOn: "none" }).stats();
    const netteteExport = statsExport.sharpness ?? 0;
    const netteteOriginale = diagnosticOriginal.nettete || 0.0001; // évite /0
    const ratio = netteteExport / netteteOriginale;
    if (ratio >= 0.85) {
      resultatNettete = {
        points: pointsMaxNettete,
        commentaire: `Netteté préservée par rapport à l'original (ratio ${ratio.toFixed(2)}).`,
      };
    } else if (ratio >= 0.6) {
      resultatNettete = {
        points: Math.round(pointsMaxNettete * 0.6),
        commentaire: `Netteté partiellement réduite par rapport à l'original (ratio ${ratio.toFixed(2)}) — à vérifier visuellement.`,
      };
    } else {
      resultatNettete = {
        points: 0,
        commentaire: `Perte de netteté importante par rapport à l'original (ratio ${ratio.toFixed(2)}) — possible flou destructif.`,
      };
    }
  } catch {
    resultatNettete = { points: 0, commentaire: "Impossible de mesurer la netteté de l'export." };
  }

  return { nettete_details: resultatNettete, export: resultatExport };
}

/**
 * Recalcule TOUJOURS côté serveur (jamais de total envoyé par le client,
 * jamais fait confiance à un total déjà stocké) — seuils du §13 cahier des
 * charges, mot pour mot : "95–100 : candidat premium; 85–94 : correction
 * ciblée; 70–84 : reprise; moins de 70 : rejet." + le défaut critique qui
 * prime sur le score : "Tout défaut critique [...] bloque la validation,
 * même avec un score élevé."
 */
export function calculerTotalEtVerdict(
  criteres: CritereQualite[],
  defautCritique: boolean,
): { total: number | null; verdict: "CANDIDAT_PREMIUM" | "CORRECTION_CIBLEE" | "REPRISE" | "REJET" | null } {
  const tousRemplis = criteres.every((c) => typeof c.pointsObtenus === "number");
  if (!tousRemplis) {
    // Grille incomplète (critères artistiques pas encore remplis par un
    // humain) — pas de total/verdict prématuré plutôt qu'un chiffre
    // trompeur basé sur seulement une partie des 100 points.
    return { total: null, verdict: null };
  }
  const total = criteres.reduce((s, c) => s + (c.pointsObtenus as number), 0);
  if (defautCritique) return { total, verdict: "REJET" };
  if (total >= 95) return { total, verdict: "CANDIDAT_PREMIUM" };
  if (total >= 85) return { total, verdict: "CORRECTION_CIBLEE" };
  if (total >= 70) return { total, verdict: "REPRISE" };
  return { total, verdict: "REJET" };
}
