import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Enveloppe native d'ELEGANZ Gestion (5 déc. 2026, préparation lancement
 * stores). `server.url` pointe vers le site Next.js déjà déployé
 * (apps/web, voir docs/PROJECT_STATUS.md) plutôt que de bundler une copie
 * statique : le code applicatif reste unique, cette enveloppe n'ajoute que
 * l'intégration native (icône, splash, barre d'état, bouton retour
 * Android, ouverture des liens externes dans le navigateur système — voir
 * apps/web/app/lib/pdf.ts).
 *
 * `appId` — identifiant de paquet Android (applicationId) / identifiant de
 * bundle iOS (CFBundleIdentifier). PROVISOIRE : "cd.eleganz.gestion"
 * suppose un futur domaine eleganz.cd (RDC), qui n'est pas encore réservé
 * (voir docs/NEXT_ACTIONS.md, point 3 — nom de domaine explicitement non
 * prioritaire). Cet identifiant est figé dès la première publication sur
 * chaque store (Google Play/App Store) : à confirmer ou changer AVANT de
 * créer les fiches développeur, jamais après.
 */
const config: CapacitorConfig = {
  appId: "cd.eleganz.gestion",
  appName: "ELEGANZ Gestion",
  webDir: "www",
  server: {
    url: "https://eleganz-production.up.railway.app/caisse",
    // L'app parle en HTTPS uniquement (l'API aussi, voir
    // apps/api/.env.example) — aucune raison d'autoriser le trafic non
    // chiffré.
    cleartext: false,
    // Les redirections internes à l'app (connexion, caisse, paramètres,
    // commandes...) restent dans la même web-view, qui ne connaît que ce
    // domaine. Tout lien EXTERNE (wa.me, PDF public...) est repris par
    // ouvrirDansNavigateurSysteme() (apps/web/app/lib/pdf.ts) et ne passe
    // jamais par cette liste.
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
      // Couleur de repère Gestion (Cobalt, voir docs/DESIGN_SYSTEM.md) —
      // fond foncé, donc icônes/texte de la barre d'état en clair
      // (Style.Light = contenu clair, pour contraster sur un fond sombre).
      style: "LIGHT",
      backgroundColor: "#17408a",
    },
  },
};

export default config;
