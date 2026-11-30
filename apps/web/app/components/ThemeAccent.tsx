"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../lib/i18n/LocaleContext";
import { api, ApiError } from "../lib/api";
import styles from "./ThemeAccent.module.css";

const CLE_STOCKAGE = "eleganz_theme_accent";

export type ThemeAccentValeur = "CLASSIQUE" | "ARDOISE" | "AMETHYSTE" | "LAGON";

const VALEURS_CONNUES: ThemeAccentValeur[] = ["CLASSIQUE", "ARDOISE", "AMETHYSTE", "LAGON"];

/**
 * Script injecté en tête de page (voir layout.tsx), même esprit que
 * SCRIPT_INIT_THEME (ThemeToggle.tsx) : pose AVANT le premier rendu la
 * dernière valeur connue en cache local, pour un affichage immédiat dès la
 * deuxième visite sur cet appareil. Contrairement au mode clair/sombre, la
 * source de vérité ici est le compte (serveur) — ce cache local n'est qu'une
 * optimisation d'affichage, resynchronisée après chaque lecture de
 * /auth/me (voir auth.tsx) ; jamais écrite directement par la personne.
 */
export const SCRIPT_INIT_THEME_ACCENT = `
(function () {
  try {
    var stocke = localStorage.getItem("${CLE_STOCKAGE}");
    if (stocke) {
      document.documentElement.setAttribute("data-theme-accent", stocke.toLowerCase());
    }
  } catch (e) {}
})();
`;

/**
 * Applique le thème de couleur au document + rafraîchit le cache local.
 * Appelé après chaque lecture de /auth/me (resynchronisation avec le
 * compte, potentiellement différente du cache de cet appareil) et, de façon
 * optimiste, dès que la personne choisit un nouveau thème (avant même la
 * réponse du serveur).
 */
export function appliquerThemeAccent(accent: string | null | undefined): void {
  const valeur = (accent || "CLASSIQUE").toLowerCase();
  document.documentElement.setAttribute("data-theme-accent", valeur);
  try {
    window.localStorage.setItem(CLE_STOCKAGE, valeur);
  } catch {
    // stockage indisponible (navigation privée) — sans conséquence, le
    // compte reste la source de vérité au prochain /auth/me.
  }
}

/**
 * Sélecteur de thème de couleur personnel (30 nov. 2026, retour
 * propriétaire — voir le commentaire sur --color-module-accent dans
 * globals.css). Persisté sur le compte (PATCH /auth/me), contrairement au
 * mode clair/sombre : ce choix doit suivre la personne sur tous ses
 * appareils. Mise à jour optimiste au clic, sans bouton "Enregistrer"
 * séparé — même esprit que les bascules à effet immédiat déjà en place
 * ailleurs sur la plateforme.
 */
export function SelecteurAccent({ valeurActuelle }: { valeurActuelle?: string | null }) {
  const { t } = useLocale();
  const [valeur, setValeur] = useState<ThemeAccentValeur>("CLASSIQUE");
  const [enCours, setEnCours] = useState<ThemeAccentValeur | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (valeurActuelle && (VALEURS_CONNUES as string[]).includes(valeurActuelle)) {
      setValeur(valeurActuelle as ThemeAccentValeur);
    }
  }, [valeurActuelle]);

  async function choisir(nouvelleValeur: ThemeAccentValeur) {
    if (nouvelleValeur === valeur || enCours) return;
    const precedente = valeur;
    setValeur(nouvelleValeur);
    appliquerThemeAccent(nouvelleValeur);
    setEnCours(nouvelleValeur);
    setErreur(null);
    try {
      await api.patch("/auth/me", { themeAccent: nouvelleValeur });
    } catch (err) {
      // Échec serveur : on annule l'affichage optimiste, pour ne pas laisser
      // croire que le choix est enregistré alors qu'il ne l'est pas.
      setValeur(precedente);
      appliquerThemeAccent(precedente);
      setErreur(err instanceof ApiError ? err.message : t("theme_accentErreur"));
    } finally {
      setEnCours(null);
    }
  }

  return (
    <div className={styles.bloc}>
      <span className={styles.titre}>{t("theme_accentTitre")}</span>
      <div className={styles.pastilles} role="radiogroup" aria-label={t("theme_accentTitre")}>
        <button
          type="button"
          onClick={() => choisir("CLASSIQUE")}
          disabled={enCours !== null}
          aria-label={t("theme_accentClassique")}
          title={t("theme_accentClassique")}
          role="radio"
          aria-checked={valeur === "CLASSIQUE"}
          className={`${styles.pastille} ${styles.pastilleClassique} ${
            valeur === "CLASSIQUE" ? styles.pastilleActive : ""
          }`}
        />
        <button
          type="button"
          onClick={() => choisir("ARDOISE")}
          disabled={enCours !== null}
          aria-label={t("theme_accentArdoise")}
          title={t("theme_accentArdoise")}
          role="radio"
          aria-checked={valeur === "ARDOISE"}
          className={`${styles.pastille} ${valeur === "ARDOISE" ? styles.pastilleActive : ""}`}
          style={{ backgroundColor: "#3e4654" }}
        />
        <button
          type="button"
          onClick={() => choisir("AMETHYSTE")}
          disabled={enCours !== null}
          aria-label={t("theme_accentAmethyste")}
          title={t("theme_accentAmethyste")}
          role="radio"
          aria-checked={valeur === "AMETHYSTE"}
          className={`${styles.pastille} ${valeur === "AMETHYSTE" ? styles.pastilleActive : ""}`}
          style={{ backgroundColor: "#5b3e86" }}
        />
        <button
          type="button"
          onClick={() => choisir("LAGON")}
          disabled={enCours !== null}
          aria-label={t("theme_accentLagon")}
          title={t("theme_accentLagon")}
          role="radio"
          aria-checked={valeur === "LAGON"}
          className={`${styles.pastille} ${valeur === "LAGON" ? styles.pastilleActive : ""}`}
          style={{ backgroundColor: "#0f6b6b" }}
        />
      </div>
      <span className={styles.aide}>{t("theme_accentAide")}</span>
      {erreur && <span className={styles.erreur}>{erreur}</span>}
    </div>
  );
}
