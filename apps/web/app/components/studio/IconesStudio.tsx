/**
 * Icônes du Studio Créatif IA (20 déc. 2026, refonte visuelle demandée par
 * le propriétaire — "rendu et présentation semblable à la capture jointe").
 * SVG pur, dessiné à la main : aucune nouvelle dépendance (ni bibliothèque
 * d'icônes, ni police d'icônes) — conforme à CLAUDE.md, "jamais de nouvel
 * abonnement ou matériel/dépendance sans accord". Un seul fichier partagé
 * entre StudioIndependantPage (page.tsx, lien de marque avant connexion) et
 * StudioShell.tsx (bloc de marque + navigation), pour ne jamais dessiner
 * deux fois la même icône avec un tracé qui diverge.
 */

import type { ReactElement, ReactNode } from "react";

type ProprietesIcone = { className?: string };

export function IconeDiaphragme({ className }: ProprietesIcone) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" />
      <path d="M12 4.2 15 9.6 9 9.6 Z" />
      <path d="M19.1 8.3 15.6 11.3 13.1 6.1 Z" />
      <path d="M19.4 15.9 14.9 14.6 18.2 10.3 Z" />
      <path d="M12.9 19.8 10.8 14.9 16.4 15.7 Z" />
      <path d="M5.1 16.5 7.9 12.9 10.6 17.7 Z" />
      <path d="M4.6 9.2 9.3 9.9 6.6 14.4 Z" />
    </svg>
  );
}

function Svg({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

// Une icône par menu de StudioShell.tsx, dans l'ordre déclaré de MENUS —
// motifs simples et génériques (pas de dépendance à une bibliothèque
// d'icônes), choisis pour évoquer chaque espace sans prétendre à une
// illustration détaillée.
export const ICONES_MENU: Record<string, (props: ProprietesIcone) => ReactElement> = {
  accueil: ({ className }) => (
    <Svg className={className}>
      <path d="M4 11.5 12 4l8 7.5" />
      <path d="M6 10v9h12v-9" />
    </Svg>
  ),
  studio_creatif: ({ className }) => (
    <Svg className={className}>
      <rect x="3" y="7" width="18" height="13" rx="1.5" />
      <path d="M8 7 10 4h4l2 3" />
      <circle cx="12" cy="13.5" r="3.4" />
    </Svg>
  ),
  design_collections: ({ className }) => (
    <Svg className={className}>
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <rect x="13" y="3" width="8" height="8" rx="1" />
      <rect x="3" y="13" width="8" height="8" rx="1" />
      <rect x="13" y="13" width="8" height="8" rx="1" />
    </Svg>
  ),
  galerie_validation: ({ className }) => (
    <Svg className={className}>
      <rect x="3" y="4" width="18" height="14" rx="1.5" />
      <path d="M3 15l5-5 4 4 3-3 6 6" />
      <circle cx="8" cy="9" r="1.4" />
    </Svg>
  ),
  production_qualite: ({ className }) => (
    <Svg className={className}>
      <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
    </Svg>
  ),
  centre_affinity: ({ className }) => (
    <Svg className={className}>
      <path d="M13 3 4 14h6l-1 7 9-11h-6z" />
    </Svg>
  ),
  bibliotheque: ({ className }) => (
    <Svg className={className}>
      <path d="M4 4.5v15M9 4v15.5M14 4.5v15M18.5 5l2 14.5" />
    </Svg>
  ),
  export_parametres: ({ className }) => (
    <Svg className={className}>
      <path d="M12 3v12M8 11l4 4 4-4" />
      <path d="M4 17v2.5a1.5 1.5 0 0 0 1.5 1.5h13a1.5 1.5 0 0 0 1.5-1.5V17" />
    </Svg>
  ),
};
