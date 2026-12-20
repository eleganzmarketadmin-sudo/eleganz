"use client";

import { useEffect } from "react";

const CLE_RELANCE = "eleganz_relance_apres_erreur_chunk";
const FENETRE_MS = 15000;

function estErreurDeChunkPerime(message: string | undefined): boolean {
  if (!message) return false;
  return /ChunkLoadError|Loading chunk [\w.-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    message,
  );
}

// Un <script> ou <link> qui référence un fichier de build (nom figé par un
// hash, /_next/static/...) et qui échoue à charger (404, le fichier a été
// supprimé au déploiement suivant) est le MÊME symptôme qu'un chunk chargé
// paresseusement qui échoue — seulement pour le bundle chargé dès le
// PREMIER rendu de la page plutôt qu'un import différé. Voir le commentaire
// de la fonction ci-dessous pour pourquoi ce cas a besoin de son propre
// écouteur, distinct des erreurs JS classiques gérées par estErreurDeChunkPerime.
function estEchecDeRessourceDeChunk(cible: EventTarget | null): boolean {
  if (!(cible instanceof HTMLElement)) return false;
  const url =
    cible instanceof HTMLScriptElement
      ? cible.src
      : cible instanceof HTMLLinkElement
        ? cible.href
        : "";
  return url.includes("/_next/static/");
}

/**
 * Filet de sécurité pour un onglet resté ouvert pendant un déploiement
 * (19 nov. 2026, signalement récurrent : "la connexion ne fonctionne pas sur
 * tous les navigateurs, oblige à vider l'historique/les cookies"). Les
 * correctifs du service worker (voir public/sw.js, scripts/inject-sw-
 * version.js, 14 nov. 2026) règlent le cas d'une page HTML/JS figée dans le
 * CACHE du service worker d'un déploiement à l'autre — mais pas celui-ci :
 * un onglet déjà ouvert AVANT un déploiement garde en mémoire le bundle JS
 * de l'ancienne version, et s'il tente ensuite de charger paresseusement un
 * morceau (chunk) de code dont le nom a changé au déploiement suivant
 * (fichier désormais introuvable côté serveur, 404), le navigateur lève une
 * erreur de chargement de module — sans aucun rapport avec le service
 * worker ni avec un cache à vider manuellement. Jusqu'ici rien n'écoutait
 * cette erreur précise : l'écran restait figé/muet, exactement le symptôme
 * signalé, et seul un rechargement complet (souvent perçu à tort comme
 * nécessitant de "vider les cookies") le réparait.
 *
 * On écoute donc directement cette erreur plutôt que de compter sur
 * global-error.tsx (qui ne capture que les erreurs remontées par React
 * pendant un rendu — un échec de chargement de chunk se produit souvent
 * avant même d'atteindre un composant, via une promesse rejetée) et on
 * déclenche un rechargement complet, au plus une fois toutes les 15
 * secondes (sessionStorage, par onglet) pour ne jamais boucler indéfiniment
 * si l'erreur persiste pour une autre raison (vraie panne réseau, par
 * exemple) — tout en restant capable de se redéclencher plus tard si
 * l'onglet survit à un déploiement suivant.
 *
 * Ajout du 20 déc. 2026 (signalement Studio Créatif IA : "le bouton ne
 * prend pas", onglet resté figé sur un écran totalement vide — ni le
 * contenu de la page, ni même global-error.tsx, n'avait eu l'occasion de
 * s'afficher). Cause distincte de celle décrite ci-dessus : ici ce n'est
 * pas un chunk chargé PARESSEUSEMENT après coup qui échoue (ça, c'est le
 * cas déjà couvert par estErreurDeChunkPerime/surErreur), mais le <script>
 * du bundle initial lui-même, référencé dès le premier HTML de la page —
 * si CE fichier n'existe plus côté serveur (404, déploiement suivant), le
 * navigateur lève une erreur de chargement de RESSOURCE, pas une erreur JS
 * classique. Deux différences cruciales avec une erreur JS : (1) son
 * message n'est jamais exploitable (ErrorEvent.message est vide pour un
 * échec de ressource, estErreurDeChunkPerime ne peut donc rien y
 * reconnaître) — on identifie plutôt la ressource en cause par son
 * élément/URL (/_next/static/...), voir estEchecDeRessourceDeChunk ; (2)
 * elle ne REMONTE jamais en bulle (bubbling) jusqu'à `window` — seule la
 * phase de CAPTURE (3ᵉ argument `true` ci-dessous) permet à un écouteur posé
 * sur `window` de la voir passer. Sans ce second écouteur, exactement ce
 * cas — le plus précoce et le plus silencieux de tous, puisqu'il peut
 * survenir avant même que React (et donc cette page) n'ait eu la moindre
 * chance de s'exécuter — échappait entièrement au filet de sécurité.
 */
export function ChunkErrorRecovery() {
  useEffect(() => {
    function relancer() {
      let dernierEssai = 0;
      try {
        dernierEssai = Number(sessionStorage.getItem(CLE_RELANCE) || 0);
      } catch {
        // Stockage bloqué (navigation privée stricte) — on continue sans
        // garde anti-boucle plutôt que de laisser l'écran figé sans rien
        // faire ; au pire un rechargement redondant, jamais pire que l'état
        // actuel.
      }
      if (Date.now() - dernierEssai < FENETRE_MS) return;
      try {
        sessionStorage.setItem(CLE_RELANCE, String(Date.now()));
      } catch {
        // Idem ci-dessus.
      }
      window.location.reload();
    }

    function surErreur(e: ErrorEvent) {
      if (estErreurDeChunkPerime(e.message)) relancer();
    }
    function surErreurRessource(e: Event) {
      if (estEchecDeRessourceDeChunk(e.target)) relancer();
    }
    function surRejetNonGere(e: PromiseRejectionEvent) {
      const message = e.reason instanceof Error ? e.reason.message : String(e.reason);
      if (estErreurDeChunkPerime(message)) relancer();
    }

    window.addEventListener("error", surErreur);
    // capture: true — nécessaire pour voir passer les échecs de chargement
    // de ressource (<script>/<link>), qui ne remontent jamais en bulle ;
    // voir le commentaire ci-dessus. Les erreurs JS classiques continuent
    // d'être vues normalement par surErreur (ajouté sans capture ci-dessus),
    // ce deuxième écouteur leur est indifférent (estEchecDeRessourceDeChunk
    // renvoie false pour une cible qui n'est pas un <script>/<link>).
    window.addEventListener("error", surErreurRessource, true);
    window.addEventListener("unhandledrejection", surRejetNonGere);
    return () => {
      window.removeEventListener("error", surErreur);
      window.removeEventListener("error", surErreurRessource, true);
      window.removeEventListener("unhandledrejection", surRejetNonGere);
    };
  }, []);

  return null;
}
