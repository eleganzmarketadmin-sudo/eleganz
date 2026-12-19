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

/**
 * Moteur paramétrable partagé — §11 du cahier des charges : "régénérer une
 * seule variante" et "combiner décor et lumière" (19 déc. 2026). Les trois
 * recettes fixes ci-dessus (`recetteBeauteNaturelle`/`recetteCinemaEditorial`/
 * `recetteNoirEtBlancMasterpiece`) restent inchangées — elles produisent
 * TOUJOURS le triptyque initial A/B/C à la création d'une photo. Cette
 * fonction factorise le MÊME type de pipeline sharp (gain de contraste
 * centré + balance chaud/froid + saturation + netteté, ou noir & blanc) pour
 * une régénération ou une combinaison ultérieure, avec des paramètres soit
 * ajustés manuellement par l'utilisateur, soit empruntés à deux concepts
 * différents (combinaison). Jamais une "fusion" de pixels entre deux
 * images : une combinaison "décor/lumière" sur ce moteur déterministe ne
 * peut combiner que des PARAMÈTRES DE RÉGLAGE (exposition/contraste d'un
 * côté, teinte/saturation de l'autre) appliqués à la MÊME photo source —
 * un vrai changement de décor reste du ressort du pont Affinity/IA Canva
 * (voir studio.service.ts::creerJobAffinity), jamais simulé ici.
 */
export interface ParametresPersonnalises {
  pente: number; // contraste, 1.0 = neutre
  liftExposition: number; // décalage d'exposition, -60..60
  rechauffement: number; // teinte chaud(+)/froid(-), -30..30 — ignoré si noirEtBlanc
  saturation: number; // 0..2.5 — ignoré si noirEtBlanc
  sigmaNettete: number; // 0.1..3
  noirEtBlanc: boolean;
}

const BORNES_PERSONNALISATION = {
  pente: [0.5, 2.0] as const,
  liftExposition: [-60, 60] as const,
  rechauffement: [-30, 30] as const,
  saturation: [0, 2.5] as const,
  sigmaNettete: [0.1, 3] as const,
};

function borner(valeur: number, [min, max]: readonly [number, number]): number {
  if (!Number.isFinite(valeur)) return min;
  return Math.max(min, Math.min(max, valeur));
}

/**
 * Jamais des paramètres bruts envoyés par le client directement dans
 * `.linear()`/`.modulate()` sans passer par cette fonction — les photos et
 * les requêtes sont des données non fiables (CLAUDE.md du module), une
 * valeur extrême ou non numérique ne doit jamais produire un fichier
 * corrompu ni un pipeline sharp qui lève une exception non maîtrisée.
 */
export function clamperParametresPersonnalises(p: Partial<ParametresPersonnalises>): ParametresPersonnalises {
  return {
    pente: borner(p.pente ?? 1, BORNES_PERSONNALISATION.pente),
    liftExposition: borner(p.liftExposition ?? 0, BORNES_PERSONNALISATION.liftExposition),
    rechauffement: borner(p.rechauffement ?? 0, BORNES_PERSONNALISATION.rechauffement),
    saturation: borner(p.saturation ?? 1, BORNES_PERSONNALISATION.saturation),
    sigmaNettete: borner(p.sigmaNettete ?? 0.8, BORNES_PERSONNALISATION.sigmaNettete),
    noirEtBlanc: p.noirEtBlanc === true,
  };
}

export async function recetteParametree(
  buffer: Buffer,
  parametresBruts: Partial<ParametresPersonnalises>,
): Promise<{ export: Buffer; preview: Buffer; parametres: ParametresPersonnalises }> {
  const params = clamperParametresPersonnalises(parametresBruts);
  const offset = offsetContrasteCentre(params.pente, params.liftExposition);

  let pipeline = sharp(buffer);
  if (params.noirEtBlanc) {
    pipeline = pipeline.greyscale().linear(params.pente, offset).sharpen({ sigma: params.sigmaNettete });
  } else {
    pipeline = pipeline
      .linear(
        [params.pente, params.pente, params.pente],
        [offset + params.rechauffement, offset, offset - params.rechauffement],
      )
      .modulate({ saturation: params.saturation })
      .sharpen({ sigma: params.sigmaNettete });
  }

  const fichiers = await finaliser(pipeline);
  return { ...fichiers, parametres: params };
}

/**
 * Convertit les `parametres` stockés d'un concept A/B/C/EXTRA existant (qui
 * n'ont pas tous la même forme — voir les trois recettes fixes ci-dessus,
 * B appelle sa teinte "froid" avec le signe inversé, C n'a ni teinte ni
 * saturation puisqu'il est en noir & blanc) vers la forme canonique
 * `ParametresPersonnalises`, pour que l'écran "régénérer cette variante"
 * puisse toujours proposer les mêmes curseurs quelle que soit l'origine du
 * concept. Approximatif par construction pour un concept déjà régénéré par
 * le pont Affinity (recette non "_v1" déterministe) : renvoie alors des
 * valeurs neutres plutôt que d'halluciner une correspondance.
 */
export function normaliserParametresConcept(recette: string, parametres: unknown): ParametresPersonnalises {
  const p = (parametres ?? {}) as Record<string, unknown>;
  const nombre = (cle: string, defaut: number): number => (typeof p[cle] === "number" ? (p[cle] as number) : defaut);

  if (recette === "noir_et_blanc_masterpiece_v1") {
    return clamperParametresPersonnalises({
      pente: nombre("pente", 1.18),
      liftExposition: 0,
      rechauffement: 0,
      saturation: 1,
      sigmaNettete: nombre("sigmaNettete", 0.8),
      noirEtBlanc: true,
    });
  }
  if (recette === "cinema_editorial_v1") {
    return clamperParametresPersonnalises({
      pente: nombre("pente", 1.2),
      liftExposition: nombre("liftExposition", -9),
      rechauffement: -nombre("froid", 6), // "froid" = teinte inversée de "rechauffement"
      saturation: nombre("saturation", 0.88),
      sigmaNettete: nombre("sigmaNettete", 0.8),
      noirEtBlanc: false,
    });
  }
  if (recette === "beaute_naturelle_v1") {
    return clamperParametresPersonnalises({
      pente: nombre("pente", 1.06),
      liftExposition: nombre("liftExposition", 0),
      rechauffement: nombre("rechauffement", 5),
      saturation: nombre("saturation", 1.05),
      sigmaNettete: nombre("sigmaNettete", 0.8),
      noirEtBlanc: false,
    });
  }
  // Concept déjà personnalisé (régénération/combinaison antérieure) — les
  // paramètres sont déjà dans la forme canonique.
  if (recette === "regeneration_parametree_v1" || recette === "combinaison_v1") {
    return clamperParametresPersonnalises(p as Partial<ParametresPersonnalises>);
  }
  // Origine inconnue (ex. résultat importé depuis le pont Affinity) — valeurs
  // neutres plutôt qu'une approximation inventée.
  return clamperParametresPersonnalises({});
}

/**
 * Catalogue des modèles de retouche (19 déc. 2026, §11 — menu dédié
 * "Bibliothèque" : "Recettes... modèles..."). Données STATIQUES (jamais
 * stockées en base, jamais modifiables depuis l'interface) décrivant les
 * trois recettes fixes appliquées à chaque import (voir les fonctions
 * recette* ci-dessus pour l'implémentation réelle) ainsi que les deux
 * moteurs paramétrables. Jamais un "modèle" qui n'existe pas réellement :
 * ces 5 entrées sont exactement les seules recettes que ce service sait
 * produire.
 */
export interface ModeleRetoucheCatalogue {
  recette: string;
  nom: string;
  intention: string;
  type: "fixe" | "parametrable";
  // Code A/B/C pour un modèle fixe appliqué automatiquement à l'import ;
  // absent pour un moteur paramétrable (jamais appliqué seul, toujours
  // déclenché depuis "régénérer"/"combiner" en Galerie/Validation).
  code?: "A" | "B" | "C";
}

export const MODELES_RETOUCHE_CATALOGUE: ModeleRetoucheCatalogue[] = [
  {
    recette: "beaute_naturelle_v1",
    nom: "Beauté Naturelle",
    intention: "Lumière naturelle corrigée, teint préservé, contraste rééquilibré sur la mesure réelle de la photo.",
    type: "fixe",
    code: "A",
  },
  {
    recette: "cinema_editorial_v1",
    nom: "Cinéma Éditorial",
    intention: "Ambiance dramatique à froid, contraste cinéma dosé sur la mesure réelle, jamais un simple assombrissement.",
    type: "fixe",
    code: "B",
  },
  {
    recette: "noir_et_blanc_masterpiece_v1",
    nom: "Noir & Blanc Masterpiece",
    intention: "Monochrome contrasté, courbe calée sur l'histogramme réel de la photo, pas un filtre gris plaqué.",
    type: "fixe",
    code: "C",
  },
  {
    recette: "regeneration_parametree_v1",
    nom: "Régénération paramétrée",
    intention:
      "Moteur partagé (contraste/exposition/teinte/saturation/netteté/N&B) utilisé pour régénérer une variante avec des réglages personnalisés — voir Galerie/Validation.",
    type: "parametrable",
  },
  {
    recette: "combinaison_v1",
    nom: "Combinaison",
    intention:
      "Mélange la lumière/contraste d'une variante et la teinte/saturation d'une autre, même photo source — jamais un montage de décor réel.",
    type: "parametrable",
  },
];
