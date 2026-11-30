import localFont from "next/font/local";

// 30 nov. 2026 (incident déploiement Railway — voir commit pour le détail) :
// basculé de next/font/google vers next/font/local. `next/font/google`
// télécharge les fichiers de police DEPUIS Google au moment du build — deux
// déploiements Railway de suite ont échoué ("An error occurred in
// `next/font`" / "Build failed because of webpack errors") à cause d'un
// problème réseau ponctuel atteignant ce CDN depuis le conteneur de build.
// Les fichiers .woff2 ci-dessous (sous-ensemble latin, mêmes graisses/styles
// qu'avant, extraits des paquets npm @fontsource officiels) sont désormais
// commités dans le dépôt : le build n'a plus besoin du tout d'internet pour
// les polices, donc ce risque disparaît pour de bon. Mêmes noms de variable
// CSS (--font-display/--font-body/--font-mono) qu'avant : aucun autre
// fichier à toucher.

// Titres Marketplace : serif à empattements taillés, du caractère.
export const fraunces = localFont({
  src: [
    { path: "./fonts/fraunces-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/fraunces-latin-500-italic.woff2", weight: "500", style: "italic" },
    { path: "./fonts/fraunces-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/fraunces-latin-600-italic.woff2", weight: "600", style: "italic" },
  ],
  variable: "--font-display",
  display: "swap",
});

// Interface et texte courant, les deux produits.
export const plexSans = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-body",
  display: "swap",
});

// Argent, quantités, tout chiffre qui doit s'aligner.
export const plexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
});
