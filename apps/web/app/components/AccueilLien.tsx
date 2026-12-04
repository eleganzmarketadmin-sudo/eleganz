import Link from "next/link";
import styles from "./AccueilLien.module.css";

/**
 * Lien de retour vers la page d'accueil ELEGANZ ("/") — demande UX du
 * 15 oct. 2026, point 1 : jusqu'ici, sortir d'un module (Gestion, Centre de
 * pilotage, Secourable, Livreur, Marketplace) n'était possible qu'avec le
 * bouton retour du navigateur. Volontairement distinct du logo/nom du
 * module affiché à côté (qui reste le repère de "où je suis"), pour que ce
 * lien précis et son intention ("sortir d'ici") ne soient jamais ambigus.
 *
 * `etiquette` (21 nov. 2026, polissage des volets mobiles d'en-tête) : rend
 * le lien comme une ligne de menu pleine largeur, texte toujours visible,
 * sur la couleur de surface du thème — pour s'intégrer au volet "options"
 * repliable de chaque coquille (fond clair/sombre selon le thème, jamais
 * le fond sombre fixe de la barre d'en-tête). Sans ce prop, comportement
 * strictement inchangé (icône + texte sur fond sombre fixe de l'en-tête).
 *
 * `href`/`label`/`titre`/`icone` (4 déc. 2026, retour propriétaire — page
 * boutique partagée) : surcharges optionnelles, toutes avec une valeur par
 * défaut identique au comportement d'origine — les 5 coquilles (Gestion,
 * Admin, Comptable, Livreur, Institution) continuent d'appeler `<AccueilLien
 * />` sans argument et restent donc strictement inchangées. Seul
 * MarketplaceHeader s'en sert, pour remplacer ce lien par "Parcourir la
 * vitrine" sur une page boutique (voir son propre commentaire) — un
 * acheteur arrivé par un lien de boutique partagé ne doit pas être renvoyé
 * vers l'accueil ELEGANZ par ce qui ressemble au même bouton qu'ailleurs.
 */
export function AccueilLien({
  etiquette,
  href = "/",
  label = "Accueil",
  titre = "Retour à la page d'accueil ELEGANZ",
  icone = "←",
}: { etiquette?: boolean; href?: string; label?: string; titre?: string; icone?: string } = {}) {
  return (
    <Link
      href={href}
      className={etiquette ? styles.lienEtiquette : styles.lien}
      title={titre}
      aria-label={titre}
    >
      <span aria-hidden="true">{icone}</span>
      <span className={etiquette ? undefined : styles.texte}>{label}</span>
    </Link>
  );
}
