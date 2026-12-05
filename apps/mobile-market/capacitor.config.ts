import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Enveloppe native d'ELEGANZ Market (5 déc. 2026, préparation lancement
 * stores). Voir le commentaire jumeau dans apps/mobile-gestion/
 * capacitor.config.ts pour le raisonnement complet (server.url plutôt que
 * bundle statique, appId provisoire, navigation externe).
 */
const config: CapacitorConfig = {
  appId: "cd.eleganz.market",
  appName: "ELEGANZ Market",
  webDir: "www",
  server: {
    url: "https://eleganz-production.up.railway.app/marketplace",
    cleartext: false,
    allowNavigation: ["eleganz-production.up.railway.app", "eleganz-api-production.up.railway.app"],
  },
  ios: {
    contentInset: "automatic",
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: "#f3f3ee",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
    },
    StatusBar: {
      // Couleur de repère Market (Magenta Sape, voir
      // docs/DESIGN_SYSTEM.md et MarketplaceHeader.module.css) — fond
      // foncé, donc contenu de la barre d'état en clair.
      style: "LIGHT",
      backgroundColor: "#a62368",
    },
  },
};

export default config;
