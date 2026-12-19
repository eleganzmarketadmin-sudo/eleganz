import sharp from "sharp";

/**
 * Moteur de retouche déterministe du Studio Créatif IA — premier incrément
 * (19 déc. 2026, cahier des charges §7.B/§10 : "les retouches déterministes
 * n'appellent pas inutilement un modèle d'IA"). Aucune génération d'image
 * par IA ici : chaque concept est une transformation PHOTOMÉTRIQUE réelle
 * (niveaux, contraste, balance des couleurs, netteté, noir & blanc) calculée
 * à partir du DIAGNOSTIC MESURÉ de la photo (voir analyserPhoto ci-dessous),
 * jamais un filtre figé appliqué à l'identique sur toutes les images — exigé
 * explicitement par le cahier des charges (§7.E : "pas 60 filtres uniformes").
 *
 * Pourquoi `sharp` (libvips) plutôt qu'un moteur génératif pour ce premier
 * incrément : §10 du cahier des charges classe "correction/recadrage/
 * niveaux" dans la case "Affinity ou moteur déterministe local" et rappelle
 * que Claude "ne doit pas être présenté comme un moteur de retouche pixel
 * direct". L'automatisation Affinity et les moteurs génératifs (ComfyUI/API
 * image) sont les incréments suivants de la feuille de route (§15, étapes
 * 3-4) : ne pas les simuler ici tant qu'ils ne sont pas réellement intégrés
 * et testés.
 */

export interface DiagnosticPhoto {
  largeur: number;
  hauteur: number;
  format: string;
  orientationExifOriginale: number | null;
  // Luminance perçue (pondération ITU-R BT.709), 0-255.
  luminanceMoyenne: number;
  // Moyenne des écarts-types RGB — indicateur de contraste global, 0-255.
  ecartTypeContraste: number;
  // sharp stats().sharpness — mesure relative (convolution laplacienne),
  // pas une métrique normalisée universelle : sert uniquement à comparer
  // CETTE photo à elle-même pour doser le renforcement de netteté.
  nettete: number;
  entropie: number;
  dominante: { r: number; g: number; b: number };
}

export interface ParametresRecette {
  [cle: string]: number | string;
}

export interface ResultatConcept {
  code: "A" | "B" | "C";
  nom: string;
  intention: string;
  recette: string;
  parametres: ParametresRecette;
  export: Buffer;
  preview: Buffer;
}

const LARGEUR_PREVIEW_MAX = 1400;
// Sécurité mémoire — aucune photo "normale" n'approche cette taille ; au-delà,
// le signalement de limite (formats/export, §13) vaut mieux qu'un plantage
// serveur silencieux sur un fichier hors gabarit.
const MEGAPIXELS_MAX = 60_000_000;

function arrondi(valeur: number, decimales = 1): number {
  const f = 10 ** decimales;
  return Math.round(valeur * f) / f;
}

/**
 * Centre un gain de contraste autour du gris moyen (128) tout en appliquant
 * en plus un décalage d'exposition (`lift`) — évite qu'un simple
 * `.linear(pente, lift)` ne fasse dériver la luminosité globale quand on
 * voulait seulement renforcer le contraste. output = (x-128)*pente+128+lift.
 */
function offsetContrasteCentre(pente: number, lift: number): number {
  return 128 * (1 - pente) + lift;
}

export async function analyserPhoto(
  originalBuffer: Buffer,
): Promise<{ diagnostic: DiagnosticPhoto; orienteeBuffer: Buffer }> {
  const metadataOriginale = await sharp(originalBuffer, { failOn: "none" }).metadata();
  if (!metadataOriginale.width || !metadataOriginale.height) {
    throw new Error("Image illisible : dimensions introuvables.");
  }
  if (metadataOriginale.width * metadataOriginale.height > MEGAPIXELS_MAX) {
    throw new Error("Image trop volumineuse pour ce premier incrément du Studio Créatif (limite 60 Mpx).");
  }

  // .rotate() sans argument applique l'orientation EXIF puis la retire —
  // tous les traitements suivants partent d'une image déjà correctement
  // orientée (jamais de portrait affiché à l'horizontale).
  const { data: orienteeBuffer, info } = await sharp(originalBuffer, { failOn: "none" })
    .rotate()
    .toBuffer({ resolveWithObject: true });

  const stats = await sharp(orienteeBuffer).stats();
  const canaux = stats.channels.slice(0, 3);
  const luminanceMoyenne =
    canaux.length >= 3
      ? 0.2126 * canaux[0].mean + 0.7152 * canaux[1].mean + 0.0722 * canaux[2].mean
      : (canaux[0]?.mean ?? 128);
  const ecartTypeContraste = canaux.reduce((somme, c) => somme + c.stdev, 0) / Math.max(canaux.length, 1);

  return {
    diagnostic: {
      largeur: info.width,
      hauteur: info.height,
      format: metadataOriginale.format ?? "inconnu",
      orientationExifOriginale: metadataOriginale.orientation ?? null,
      luminanceMoyenne: arrondi(luminanceMoyenne),
      ecartTypeContraste: arrondi(ecartTypeContraste),
      nettete: arrondi(stats.sharpness ?? 0, 2),
      entropie: arrondi(stats.entropy ?? 0, 2),
      dominante: stats.dominant,
    },
    orienteeBuffer,
  };
}

async function finaliser(pipeline: sharp.Sharp): Promise<{ export: Buffer; preview: Buffer }> {
  const exportBuffer = await pipeline.clone().jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  const previewBuffer = await pipeline
    .clone()
    .resize({ width: LARGEUR_PREVIEW_MAX, height: LARGEUR_PREVIEW_MAX, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
  return { export: exportBuffer, preview: previewBuffer };
}

/**
 * Concept A — "Beauté Naturelle" : correction d'exposition douce vers un
 * gris moyen de référence, contraste adapté (renforcé seulement si l'image
 * est mesurée comme plate), léger réchauffement, netteté dosée selon la
 * netteté déjà mesurée. Jamais de désaturation — garde le rendu peau/teint
 * crédible (§8 du cahier des charges : fidélité du sujet par défaut).
 */
async function recetteBeauteNaturelle(buffer: Buffer, diag: DiagnosticPhoto): Promise<ResultatConcept> {
  const liftExposition = Math.max(-22, Math.min(22, (128 - diag.luminanceMoyenne) * 0.45));
  const pente = diag.ecartTypeContraste < 38 ? 1.14 : diag.ecartTypeContraste > 72 ? 0.98 : 1.06;
  const rechauffement = 5;
  const offset = offsetContrasteCentre(pente, liftExposition);
  const saturation = 1.05;
  const sigmaNettete = diag.nettete < 2.2 ? 1.3 : 0.6;

  const pipeline = sharp(buffer)
    .linear(
      [pente, pente, pente],
      [offset + rechauffement, offset, offset - rechauffement],
    )
    .modulate({ saturation })
    .sharpen({ sigma: sigmaNettete });

  const fichiers = await finaliser(pipeline);
  return {
    code: "A",
    nom: "Beauté Naturelle",
    intention:
      "Lumière naturelle corrigée, teint préservé, contraste rééquilibré sur la mesure réelle de la photo.",
    recette: "beaute_naturelle_v1",
    parametres: { liftExposition: arrondi(liftExposition), pente, rechauffement, saturation, sigmaNettete },
    ...fichiers,
  };
}

/**
 * Concept B — "Cinéma Éditorial" : contraste renforcé (moins si la photo est
 * déjà très contrastée, pour éviter l'écrêtage), tons légèrement assombris
 * et refroidis pour une ambiance dramatique, saturation réduite (effet
 * "filmique"), netteté renforcée pour la lecture à distance.
 */
async function recetteCinemaEditorial(buffer: Buffer, diag: DiagnosticPhoto): Promise<ResultatConcept> {
  const pente = diag.ecartTypeContraste > 72 ? 1.16 : 1.32;
  const liftExposition = -9;
  const froid = 6;
  const offset = offsetContrasteCentre(pente, liftExposition);
  const saturation = 0.88;
  const sigmaNettete = diag.nettete < 2.2 ? 1.1 : 0.8;

  const pipeline = sharp(buffer)
    .linear(
      [pente, pente, pente],
      [offset - froid, offset, offset + froid],
    )
    .modulate({ saturation })
    .sharpen({ sigma: sigmaNettete });

  const fichiers = await finaliser(pipeline);
  return {
    code: "B",
    nom: "Cinéma Éditorial",
    intention: "Ambiance dramatique à froid, contraste cinéma dosé sur la mesure réelle, jamais un simple assombrissement.",
    recette: "cinema_editorial_v1",
    parametres: { liftExposition, pente, froid, saturation, sigmaNettete },
    ...fichiers,
  };
}

/**
 * Concept C — "Noir & Blanc Masterpiece" : conversion monochrome avec une
 * courbe de contraste centrée sur le gris moyen et dosée sur l'écart-type
 * réellement mesuré (une photo plate reçoit plus de contraste qu'une photo
 * déjà contrastée) — jamais un simple `.greyscale()` plaqué tel quel.
 */
async function recetteNoirEtBlancMasterpiece(buffer: Buffer, diag: DiagnosticPhoto): Promise<ResultatConcept> {
  const pente = diag.ecartTypeContraste < 45 ? 1.28 : diag.ecartTypeContraste > 75 ? 1.08 : 1.18;
  const offset = offsetContrasteCentre(pente, 0);
  const sigmaNettete = diag.nettete < 2.2 ? 1.2 : 0.7;

  const pipeline = sharp(buffer).greyscale().linear(pente, offset).sharpen({ sigma: sigmaNettete });

  const fichiers = await finaliser(pipeline);
  return {
    code: "C",
    nom: "Noir & Blanc Masterpiece",
    intention: "Monochrome contrasté, courbe calée sur l'histogramme réel de la photo, pas un filtre gris plaqué.",
    recette: "noir_et_blanc_masterpiece_v1",
    parametres: { pente, offset: arrondi(offset), sigmaNettete },
    ...fichiers,
  };
}

export async function genererTroisConcepts(
  orienteeBuffer: Buffer,
  diagnostic: DiagnosticPhoto,
): Promise<ResultatConcept[]> {
  // Séquentiel plutôt que Promise.all : libvips travaille déjà en parallèle
  // en interne par image, et sérialiser limite le pic mémoire simultané
  // (trois pipelines pleine résolution en même temps sur un service partagé).
  const a = await recetteBeauteNaturelle(orienteeBuffer, diagnostic);
  const b = await recetteCinemaEditorial(orienteeBuffer, diagnostic);
  const c = await recetteNoirEtBlancMasterpiece(orienteeBuffer, diagnostic);
  return [a, b, c];
}
