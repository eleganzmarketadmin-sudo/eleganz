"use client";

import { useState } from "react";
import { useLocale } from "../lib/i18n/LocaleContext";
import { api, ApiError } from "../lib/api";
import styles from "./SupprimerCompte.module.css";

/**
 * Suppression de compte en libre-service (5 déc. 2026, préparation lancement
 * stores — exigée par Apple 5.1.1(v) et la politique Google Play dès qu'un
 * compte peut être créé depuis l'app : il faut pouvoir le supprimer depuis
 * l'app aussi). Repris dans chaque page "Informations du compte" (même
 * esprit que SelecteurAccent juste au-dessus) plutôt que centralisé à un
 * seul endroit, puisque le compte ELEGANZ est commun à tous les espaces.
 *
 * Geste irréversible : révélation en deux temps (bouton discret → formulaire
 * avec mot de passe + confirmation), même convention que
 * `dechargerOuvertPour` dans commandes/page.tsx, plutôt qu'une confirmation
 * JavaScript native (`window.confirm`, proscrit sur ce projet — voir
 * ChunkErrorRecovery/aucun `confirm()` ailleurs sur la plateforme).
 *
 * `apresSuppression` laisse à l'appelant le soin de déconnecter (logout()
 * de useAuth) et de rediriger — la destination après suppression diffère
 * selon l'espace (Marketplace, Gestion, Comptable...), ce composant reste
 * donc volontairement sans opinion sur la navigation.
 */
export function SupprimerCompte({ apresSuppression }: { apresSuppression: () => void }) {
  const { t } = useLocale();
  const [ouvert, setOuvert] = useState(false);
  const [motDePasse, setMotDePasse] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function confirmer(e: React.FormEvent) {
    e.preventDefault();
    setEnCours(true);
    setErreur(null);
    try {
      await api.delete("/auth/me", { password: motDePasse });
      apresSuppression();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("compte_erreurSuppression"));
      setEnCours(false);
    }
  }

  if (!ouvert) {
    return (
      <div className={styles.bloc}>
        <button type="button" className={styles.lienDanger} onClick={() => setOuvert(true)}>
          {t("compte_supprimerMonCompte")}
        </button>
      </div>
    );
  }

  return (
    <form className={styles.bloc} onSubmit={confirmer}>
      <p className={styles.avertissement}>{t("compte_avertissementSuppression")}</p>
      <label className={styles.champ}>
        <span>{t("compte_confirmerMotDePasse")}</span>
        <input
          type="password"
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      {erreur && <div className={styles.erreur}>{erreur}</div>}
      <div className={styles.actions}>
        <button type="submit" className={styles.boutonDanger} disabled={enCours || !motDePasse}>
          {enCours ? t("profil_enregistrementEnCours") : t("compte_confirmerSuppression")}
        </button>
        <button
          type="button"
          className={styles.boutonSecondaire}
          onClick={() => {
            setOuvert(false);
            setMotDePasse("");
            setErreur(null);
          }}
          disabled={enCours}
        >
          {t("action_annuler")}
        </button>
      </div>
    </form>
  );
}
