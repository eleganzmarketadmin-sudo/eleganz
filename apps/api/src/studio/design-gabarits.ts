import sharp from "sharp";

/**
 * Moteur natif de "Design et collections" (19 déc. 2026, §11 du cahier des
 * charges — menu dédié : "Cartes, cadres, affiches, albums, cohérence de
 * collection, personnalisation."). Choix explicite du propriétaire via
 * AskUserQuestion : "Moteur natif ELEGANZ" — composition déterministe par
 * `sharp` (photo + cadre/ornements + texte en SVG), JAMAIS une intégration
 * Canva ni un outil de montage libre (pas de glisser-déposer, pas de
 * bibliothèque d'éléments arbitraires) — ce module compose un petit
 * catalogue FERMÉ de gabarits réels, honnêtement limité à ce qu'il sait
 * réellement produire.
 *
 * Chaque gabarit est ancré sur un format papier réel à 300 dpi (même
 * rigueur que export-avance.ts::dimensionsCiblesPixels) — jamais une
 * dimension arbitraire non justifiée. La photo source est toujours le
 * fichier `export` déjà produit par un concept (voir studio.service.ts) :
 * ce moteur ne retouche rien, il COMPOSE une photo déjà traitée dans une
 * mise en page.
 */

const DPI = 300;
const MM_PAR_POUCE = 25.4;
const CM_PAR_POUCE = 2.54;
const pxDepuisMm = (mm: number) => Math.round((mm / MM_PAR_POUCE) * DPI);
const pxDepuisCm = (cm: number) => Math.round((cm / CM_PAR_POUCE) * DPI);

export type FamilleGabarit = "carte" | "cadre" | "affiche" | "album";

export interface GabaritDesign {
  id: string;
  nom: string;
  famille: FamilleGabarit;
  description: string;
  largeur: number;
  hauteur: number;
}

export const GABARITS_DESIGN: GabaritDesign[] = [
  {
    id: "carte_voeux_classique",
    nom: "Carte de vœux classique",
    famille: "carte",
    description: "Format carte A6, cadre fin, titre et sous-titre sous la photo — idéal vœux/anniversaire/faire-part.",
    largeur: pxDepuisMm(105),
    hauteur: pxDepuisMm(148),
  },
  {
    id: "cadre_galerie",
    nom: "Cadre galerie Fine Art",
    famille: "cadre",
    description: "Format carré 20×20 cm, large marge blanche et filet fin — présentation épurée, titre discret en bas.",
    largeur: pxDepuisCm(20),
    hauteur: pxDepuisCm(20),
  },
  {
    id: "affiche_evenement",
    nom: "Affiche événement",
    famille: "affiche",
    description: "Format A3, photo plein cadre et bandeau de couleur avec grand titre — mariage, anniversaire, lancement.",
    largeur: pxDepuisMm(297),
    hauteur: pxDepuisMm(420),
  },
  {
    id: "planche_album",
    nom: "Planche d'album",
    famille: "album",
    description: "Format A5 paysage, photo encadrée et bandeau de légende — page d'album ou de collection.",
    largeur: pxDepuisMm(210),
    hauteur: pxDepuisMm(148),
  },
];

// Pour validation DTO (@IsIn) — toujours dérivé du catalogue ci-dessus,
// jamais une liste dupliquée à la main qui pourrait diverger.
export const GABARIT_IDS_DESIGN = GABARITS_DESIGN.map((g) => g.id) as [string, ...string[]];

export function trouverGabarit(id: string): GabaritDesign {
  const gabarit = GABARITS_DESIGN.find((g) => g.id === id);
  if (!gabarit) throw new Error(`Gabarit de design inconnu : "${id}".`);
  return gabarit;
}

const ACCENT_PAR_DEFAUT = "#1a1a1a";
const HEX_VALIDE = /^#[0-9a-fA-F]{6}$/;

function validerHex(hex: string | undefined): string {
  if (!hex) return ACCENT_PAR_DEFAUT;
  return HEX_VALIDE.test(hex) ? hex : ACCENT_PAR_DEFAUT;
}

// Les titres/sous-titres sont saisis par l'utilisateur et injectés tels
// quels dans un document SVG — échappement XML obligatoire (jamais une
// confiance aveugle dans du texte libre, même venant d'un compte
// authentifié).
function echapperXml(texte: string): string {
  return texte
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface ParametresDesign {
  titre?: string;
  sousTitre?: string;
  accentHex?: string;
}

export interface DesignCompose {
  buffer: Buffer;
  largeur: number;
  hauteur: number;
}

export async function composerDesign(
  photoBuffer: Buffer,
  gabaritId: string,
  params: ParametresDesign,
): Promise<DesignCompose> {
  const gabarit = trouverGabarit(gabaritId);
  const accent = validerHex(params.accentHex);
  // Texte brut (tronqué, PAS encore échappé) — chaque composeur échappe
  // lui-même au moment de l'insertion dans le SVG, APRÈS toute transformation
  // de casse (ex. majuscules sur "cadre_galerie") : échapper puis
  // transformer la casse casserait les entités XML (&amp; -> &AMP;, invalide).
  const titre = params.titre ? params.titre.slice(0, 80) : null;
  const sousTitre = params.sousTitre ? params.sousTitre.slice(0, 80) : null;

  switch (gabarit.id) {
    case "carte_voeux_classique":
      return composerCarteVoeux(photoBuffer, gabarit, accent, titre, sousTitre);
    case "cadre_galerie":
      return composerCadreGalerie(photoBuffer, gabarit, accent, titre, sousTitre);
    case "affiche_evenement":
      return composerAfficheEvenement(photoBuffer, gabarit, accent, titre, sousTitre);
    case "planche_album":
      return composerPlancheAlbum(photoBuffer, gabarit, accent, titre, sousTitre);
    default:
      // Inatteignable (trouverGabarit aurait déjà levé) — filet de sécurité
      // TypeScript pour le `switch` exhaustif.
      throw new Error(`Gabarit de design non implémenté : "${gabarit.id}".`);
  }
}

async function composerCarteVoeux(
  photoBuffer: Buffer,
  gabarit: GabaritDesign,
  accent: string,
  titre: string | null,
  sousTitre: string | null,
): Promise<DesignCompose> {
  const { largeur, hauteur } = gabarit;
  const marge = Math.round(largeur * 0.08);
  const zoneTexteHauteur = titre || sousTitre ? Math.round(hauteur * 0.16) : Math.round(hauteur * 0.04);
  const zoneLargeur = largeur - marge * 2;
  const zoneHauteur = hauteur - marge * 2 - zoneTexteHauteur;

  const photoRedim = await sharp(photoBuffer)
    .resize({ width: zoneLargeur, height: zoneHauteur, fit: "cover" })
    .jpeg({ quality: 95 })
    .toBuffer();

  const svg = `
    <svg width="${largeur}" height="${hauteur}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${marge - 4}" y="${marge - 4}" width="${zoneLargeur + 8}" height="${zoneHauteur + 8}" fill="none" stroke="${accent}" stroke-width="3"/>
      ${titre ? `<text x="${largeur / 2}" y="${marge + zoneHauteur + zoneTexteHauteur * 0.55}" font-family="Georgia, serif" font-size="${Math.round(largeur * 0.075)}" fill="${accent}" text-anchor="middle">${echapperXml(titre)}</text>` : ""}
      ${sousTitre ? `<text x="${largeur / 2}" y="${marge + zoneHauteur + zoneTexteHauteur * 0.85}" font-family="Georgia, serif" font-size="${Math.round(largeur * 0.04)}" fill="#555555" text-anchor="middle">${echapperXml(sousTitre)}</text>` : ""}
    </svg>
  `;

  const resultat = await sharp({ create: { width: largeur, height: hauteur, channels: 3, background: "#fdfbf7" } })
    .composite([
      { input: photoRedim, top: marge, left: marge },
      { input: Buffer.from(svg), top: 0, left: 0 },
    ])
    .jpeg({ quality: 95, mozjpeg: true })
    .withMetadata({ density: DPI })
    .toBuffer();

  return { buffer: resultat, largeur, hauteur };
}

async function composerCadreGalerie(
  photoBuffer: Buffer,
  gabarit: GabaritDesign,
  accent: string,
  titre: string | null,
  _sousTitre: string | null,
): Promise<DesignCompose> {
  const { largeur, hauteur } = gabarit;
  const marge = Math.round(largeur * 0.12);
  const zoneTexteHauteur = titre ? Math.round(hauteur * 0.08) : 0;
  const zoneLargeur = largeur - marge * 2;
  const zoneHauteur = hauteur - marge * 2 - zoneTexteHauteur;

  const photoRedim = await sharp(photoBuffer)
    .resize({ width: zoneLargeur, height: zoneHauteur, fit: "cover" })
    .jpeg({ quality: 95 })
    .toBuffer();

  const svg = `
    <svg width="${largeur}" height="${hauteur}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${marge - 2}" y="${marge - 2}" width="${zoneLargeur + 4}" height="${zoneHauteur + 4}" fill="none" stroke="${accent}" stroke-width="2"/>
      ${titre ? `<text x="${largeur / 2}" y="${marge + zoneHauteur + zoneTexteHauteur * 0.6}" font-family="'Times New Roman', serif" font-size="${Math.round(largeur * 0.035)}" letter-spacing="2" fill="#333333" text-anchor="middle">${echapperXml(titre.toUpperCase())}</text>` : ""}
    </svg>
  `;

  const resultat = await sharp({ create: { width: largeur, height: hauteur, channels: 3, background: "#ffffff" } })
    .composite([
      { input: photoRedim, top: marge, left: marge },
      { input: Buffer.from(svg), top: 0, left: 0 },
    ])
    .jpeg({ quality: 95, mozjpeg: true })
    .withMetadata({ density: DPI })
    .toBuffer();

  return { buffer: resultat, largeur, hauteur };
}

async function composerAfficheEvenement(
  photoBuffer: Buffer,
  gabarit: GabaritDesign,
  accent: string,
  titre: string | null,
  sousTitre: string | null,
): Promise<DesignCompose> {
  const { largeur, hauteur } = gabarit;
  const hauteurBandeau = titre || sousTitre ? Math.round(hauteur * 0.18) : 0;
  const zoneLargeur = largeur;
  const zoneHauteur = hauteur - hauteurBandeau;

  const photoRedim = await sharp(photoBuffer)
    .resize({ width: zoneLargeur, height: zoneHauteur, fit: "cover" })
    .jpeg({ quality: 95 })
    .toBuffer();

  const svg = `
    <svg width="${largeur}" height="${hauteur}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="${zoneHauteur}" width="${largeur}" height="${hauteurBandeau}" fill="${accent}"/>
      ${titre ? `<text x="${largeur / 2}" y="${zoneHauteur + hauteurBandeau * 0.45}" font-family="Georgia, serif" font-weight="bold" font-size="${Math.round(largeur * 0.06)}" fill="#ffffff" text-anchor="middle">${echapperXml(titre)}</text>` : ""}
      ${sousTitre ? `<text x="${largeur / 2}" y="${zoneHauteur + hauteurBandeau * 0.75}" font-family="Georgia, serif" font-size="${Math.round(largeur * 0.03)}" fill="#ffffff" text-anchor="middle">${echapperXml(sousTitre)}</text>` : ""}
    </svg>
  `;

  const resultat = await sharp({ create: { width: largeur, height: hauteur, channels: 3, background: "#000000" } })
    .composite([
      { input: photoRedim, top: 0, left: 0 },
      { input: Buffer.from(svg), top: 0, left: 0 },
    ])
    .jpeg({ quality: 95, mozjpeg: true })
    .withMetadata({ density: DPI })
    .toBuffer();

  return { buffer: resultat, largeur, hauteur };
}

async function composerPlancheAlbum(
  photoBuffer: Buffer,
  gabarit: GabaritDesign,
  accent: string,
  titre: string | null,
  sousTitre: string | null,
): Promise<DesignCompose> {
  const { largeur, hauteur } = gabarit;
  const marge = Math.round(largeur * 0.05);
  const hauteurLegende = titre || sousTitre ? Math.round(hauteur * 0.14) : 0;
  const zoneLargeur = largeur - marge * 2;
  const zoneHauteur = hauteur - marge * 2 - hauteurLegende;

  const photoRedim = await sharp(photoBuffer)
    .resize({ width: zoneLargeur, height: zoneHauteur, fit: "cover" })
    .jpeg({ quality: 95 })
    .toBuffer();

  const svg = `
    <svg width="${largeur}" height="${hauteur}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${marge - 3}" y="${marge - 3}" width="${zoneLargeur + 6}" height="${zoneHauteur + 6}" fill="none" stroke="${accent}" stroke-width="2"/>
      ${titre ? `<text x="${marge}" y="${marge + zoneHauteur + hauteurLegende * 0.55}" font-family="Georgia, serif" font-size="${Math.round(largeur * 0.035)}" fill="${accent}">${echapperXml(titre)}</text>` : ""}
      ${sousTitre ? `<text x="${marge}" y="${marge + zoneHauteur + hauteurLegende * 0.85}" font-family="Georgia, serif" font-size="${Math.round(largeur * 0.022)}" fill="#666666">${echapperXml(sousTitre)}</text>` : ""}
    </svg>
  `;

  const resultat = await sharp({ create: { width: largeur, height: hauteur, channels: 3, background: "#f3f1ec" } })
    .composite([
      { input: photoRedim, top: marge, left: marge },
      { input: Buffer.from(svg), top: 0, left: 0 },
    ])
    .jpeg({ quality: 95, mozjpeg: true })
    .withMetadata({ density: DPI })
    .toBuffer();

  return { buffer: resultat, largeur, hauteur };
}

// Vignette d'aperçu (écran) — jamais la pleine résolution d'impression pour
// la galerie de créations, même convention que recettes.ts::finaliser.
const LARGEUR_APERCU_MAX = 900;
export async function genererApercuDesign(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .resize({ width: LARGEUR_APERCU_MAX, height: LARGEUR_APERCU_MAX, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
}
