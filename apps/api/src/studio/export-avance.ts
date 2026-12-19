import sharp from "sharp";
// Import CommonJS correct même sans `esModuleInterop` — même remarque que
// dans variant-barcode-pdf-renderer.ts (seul autre usage de pdfkit du
// dépôt).
import PDFDocument = require("pdfkit");

/**
 * Export avancé du Studio Créatif IA (19 déc. 2026, §11 du cahier des
 * charges — menu dédié "Export / Paramètres" : "Formats, destinations,
 * profils, confidentialité, ressources, intégrations et plafonds.").
 *
 * Distinct du `export.jpg` fixe déjà créé à chaque concept
 * (StudioConcept.exportUrl, toujours JPEG qualité 92 à la résolution
 * d'origine, voir recettes.ts) : ce module ne régénère RIEN depuis
 * l'original — il reprend ce fichier déjà produit et le ré-encode dans le
 * format/la résolution demandés. Jamais de génération de détails
 * inexistants (§13 : "ne pas inventer des détails") : toute dimension
 * cible est bornée par la résolution réelle de l'original
 * (`withoutEnlargement`).
 *
 * Formats réellement pris en charge : JPEG/PNG/WebP (écran, §13), TIFF
 * (impression, encodage LZW sans perte) et PDF (impression, une page à la
 * taille exacte du papier choisi — voir construirePdfImpression). Le
 * "format natif Affinity" mentionné au §13 ("si réellement pris en
 * charge") n'est PAS implémenté ici : ce module ne sait pas écrire de
 * fichier .afphoto — seul le pont Affinity (studio.service.ts) manipule ce
 * format, jamais ce moteur.
 */

export const FORMATS_EXPORT_AUTORISES = ["jpeg", "png", "webp", "tiff", "pdf"] as const;
export type FormatExport = (typeof FORMATS_EXPORT_AUTORISES)[number];

export const RESOLUTIONS_EXPORT_AUTORISEES = ["ecran", "impression_a4", "impression_a3", "originale"] as const;
export type ResolutionExport = (typeof RESOLUTIONS_EXPORT_AUTORISEES)[number];

export const CONTENT_TYPE_PAR_FORMAT: Record<FormatExport, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  tiff: "image/tiff",
  pdf: "application/pdf",
};

export const EXTENSION_PAR_FORMAT: Record<FormatExport, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  tiff: "tiff",
  pdf: "pdf",
};

const DPI_IMPRESSION = 300;
const DPI_ECRAN = 72;
const MM_PAR_POUCE = 25.4;
const CM_PAR_POUCE = 2.54;

// Dimensions papier en mm (orientation "portrait" de référence — la vraie
// orientation produite suit celle de l'image, voir dimensionsCiblesPixels).
const FORMATS_PAPIER_MM: Record<"impression_a4" | "impression_a3", { largeur: number; hauteur: number }> = {
  impression_a4: { largeur: 210, hauteur: 297 },
  impression_a3: { largeur: 297, hauteur: 420 },
};

// Au-delà de cette taille, une image "écran" n'apporte plus rien côté
// affichage (web, réseaux sociaux) et alourdit inutilement le fichier —
// borne haute, jamais un agrandissement si l'original est plus petit.
const COTE_MAX_ECRAN_PX = 2000;

/**
 * Calcule les dimensions RÉELLEMENT produites pour une résolution demandée,
 * toujours <= dimensions de l'original (aspect ratio de l'image TOUJOURS
 * préservé — jamais de déformation ni d'agrandissement artificiel).
 */
export function dimensionsCiblesPixels(
  resolution: ResolutionExport,
  largeurOriginale: number,
  hauteurOriginale: number,
): { largeur: number; hauteur: number } {
  if (resolution === "originale") {
    return { largeur: largeurOriginale, hauteur: hauteurOriginale };
  }

  if (resolution === "ecran") {
    const coteMax = Math.max(largeurOriginale, hauteurOriginale);
    if (coteMax <= COTE_MAX_ECRAN_PX) return { largeur: largeurOriginale, hauteur: hauteurOriginale };
    const ratio = COTE_MAX_ECRAN_PX / coteMax;
    return { largeur: Math.round(largeurOriginale * ratio), hauteur: Math.round(hauteurOriginale * ratio) };
  }

  // impression_a4 / impression_a3 : boîte cible en pixels à 300 dpi, dans
  // l'orientation qui correspond à celle de l'image — puis mise à l'échelle
  // PROPORTIONNELLE à l'intérieur de cette boîte (jamais au-delà de 1:1,
  // jamais une déformation de l'aspect ratio réel de la photo).
  const papier = FORMATS_PAPIER_MM[resolution];
  const portrait = hauteurOriginale >= largeurOriginale;
  const largeurPapierMm = portrait ? papier.largeur : papier.hauteur;
  const hauteurPapierMm = portrait ? papier.hauteur : papier.largeur;
  const largeurBoitePx = Math.round((largeurPapierMm / MM_PAR_POUCE) * DPI_IMPRESSION);
  const hauteurBoitePx = Math.round((hauteurPapierMm / MM_PAR_POUCE) * DPI_IMPRESSION);

  const ratio = Math.min(largeurBoitePx / largeurOriginale, hauteurBoitePx / hauteurOriginale, 1);
  return { largeur: Math.round(largeurOriginale * ratio), hauteur: Math.round(hauteurOriginale * ratio) };
}

export interface ExportGenere {
  buffer: Buffer;
  largeur: number;
  hauteur: number;
  // Seul profil réellement appliqué par ce moteur (sharp
  // `.toColorspace("srgb")`) — jamais un profil ICC spécifique (imprimeur,
  // écran calibré) non vérifié : voir §13, "calculer... profil ICC... ne
  // pas inventer des détails".
  profilCouleur: "sRGB";
}

export interface ParametresExportAvance {
  bufferSource: Buffer;
  format: FormatExport;
  resolution: ResolutionExport;
  largeurOriginale: number;
  hauteurOriginale: number;
}

export function validerCompatibiliteFormatResolution(format: FormatExport, resolution: ResolutionExport): void {
  if (format === "pdf" && resolution !== "impression_a4" && resolution !== "impression_a3") {
    throw new Error(
      'Le format PDF n\'a de sens que pour une résolution d\'impression ("impression_a4" ou "impression_a3").',
    );
  }
}

export async function genererFichierExport(params: ParametresExportAvance): Promise<ExportGenere> {
  validerCompatibiliteFormatResolution(params.format, params.resolution);

  const { largeur, hauteur } = dimensionsCiblesPixels(
    params.resolution,
    params.largeurOriginale,
    params.hauteurOriginale,
  );
  const dpi =
    params.resolution === "impression_a4" || params.resolution === "impression_a3" ? DPI_IMPRESSION : DPI_ECRAN;

  const pipelineBase = () =>
    sharp(params.bufferSource)
      .resize({ width: largeur, height: hauteur, fit: "inside", withoutEnlargement: true })
      .toColorspace("srgb");

  if (params.format === "pdf") {
    const imageBuffer = await pipelineBase().jpeg({ quality: 95, mozjpeg: true }).toBuffer();
    const papier = params.resolution === "impression_a4" ? "A4" : "A3";
    const pdfBuffer = await construirePdfImpression(imageBuffer, largeur, hauteur, papier);
    return { buffer: pdfBuffer, largeur, hauteur, profilCouleur: "sRGB" };
  }

  let buffer: Buffer;
  switch (params.format) {
    case "jpeg":
      buffer = await pipelineBase().jpeg({ quality: 95, mozjpeg: true }).withMetadata({ density: dpi }).toBuffer();
      break;
    case "png":
      buffer = await pipelineBase().png({ compressionLevel: 9 }).withMetadata({ density: dpi }).toBuffer();
      break;
    case "webp":
      // Le format WebP n'a pas de notion de densité (dpi) standardisée —
      // `withMetadata({ density })` n'aurait aucun effet vérifiable, donc
      // volontairement omis ici plutôt qu'un réglage décoratif sans suite.
      buffer = await pipelineBase().webp({ quality: 95 }).toBuffer();
      break;
    case "tiff":
      buffer = await pipelineBase().tiff({ compression: "lzw" }).withMetadata({ density: dpi }).toBuffer();
      break;
  }

  return { buffer, largeur, hauteur, profilCouleur: "sRGB" };
}

/**
 * Une page PDF à la taille EXACTE du papier choisi, image centrée et
 * dimensionnée à partir de ses pixels réels et de la résolution
 * d'impression (300 dpi, 1 pouce = 72 points) — jamais une mise à l'échelle
 * arbitraire ni un fond perdu inventé.
 */
function construirePdfImpression(
  imageBuffer: Buffer,
  largeurPx: number,
  hauteurPx: number,
  papier: "A4" | "A3",
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: papier, margin: 0 });
    const morceaux: Buffer[] = [];
    doc.on("data", (m: Buffer) => morceaux.push(m));
    doc.on("end", () => resolve(Buffer.concat(morceaux)));
    doc.on("error", reject);

    const largeurPagePt = doc.page.width;
    const hauteurPagePt = doc.page.height;
    const largeurImagePt = (largeurPx / DPI_IMPRESSION) * 72;
    const hauteurImagePt = (hauteurPx / DPI_IMPRESSION) * 72;
    const x = Math.max(0, (largeurPagePt - largeurImagePt) / 2);
    const y = Math.max(0, (hauteurPagePt - hauteurImagePt) / 2);

    doc.image(imageBuffer, x, y, { width: largeurImagePt, height: hauteurImagePt });
    doc.end();
  });
}

// Exporté uniquement pour les tests/diagnostics — jamais utilisé pour
// afficher un "poids estimé" non mesuré ailleurs dans l'interface.
export function centimetresDepuisPixels(px: number, dpi: number): number {
  return (px / dpi) * CM_PAR_POUCE;
}
