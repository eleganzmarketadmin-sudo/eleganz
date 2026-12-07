"use client";

import { useState } from "react";
import { useAuth } from "../../lib/auth";
import { ApiError } from "../../lib/api";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { ChampMotDePasse } from "../../components/ChampMotDePasse";
import { BoutonAccueilPlateforme } from "../../components/BoutonAccueilPlateforme";
import styles from "./page.module.css";

// Portail partenaires d'affaires (7 déc. 2026, 4ᵉ volet) — contrairement à
// /livreur/connexion, pas de lien "pas de compte, en créer un" : un
// partenaire n'existe que si SA boutique l'a créé depuis Gestion →
// Partenaires (voir (gestion)/partenaires/page.tsx), jamais par
// auto-inscription — voir le commentaire sur UserRole.SHOP_PARTNER dans
// schema.prisma. Pas de lien "mot de passe oublié" non plus : seule la
// boutique peut réinitialiser ce mot de passe (PartnersController), donc un
// partenaire qui l'a perdu doit la contacter directement, pas passer par le
// circuit self-service générique.
export default function ConnexionPartenairePage() {
  const { login } = useAuth();
  const { t } = useLocale();
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function soumettre(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      await login(identifiant, motDePasse, "partenaire");
      // Navigation complète plutôt que router.push() — voir le commentaire
      // détaillé dans admin/connexion/page.tsx (13 nov. 2026).
      window.location.href = "/partenaire";
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("pconnexion_erreur"));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className={styles.cadre}>
      <div className={styles.panneauMarque}>
        <BoutonAccueilPlateforme />
        <h1>{t("pconnexion_titreMarque")}</h1>
        <p>{t("pconnexion_texteMarque")}</p>
      </div>
      <div className={styles.panneauForm}>
        {/* suppressHydrationWarning — voir le commentaire dans
            livreur/connexion/page.tsx (13 nov. 2026, ChampMotDePasse.tsx). */}
        <form className={styles.form} onSubmit={soumettre} suppressHydrationWarning>
          <h2 style={{ marginBottom: "24px" }}>{t("pconnexion_titre")}</h2>
          {erreur && <div className={styles.erreur}>{erreur}</div>}
          <div className={styles.champ}>
            <label htmlFor="identifiant">{t("compte_emailOuTelephone")}</label>
            <input
              id="identifiant"
              name="identifiant"
              type="text"
              autoComplete="username"
              value={identifiant}
              onChange={(e) => setIdentifiant(e.target.value)}
              required
              suppressHydrationWarning
            />
          </div>
          <div className={styles.champ}>
            <label htmlFor="motDePasse">{t("compte_motDePasse")}</label>
            <ChampMotDePasse
              id="motDePasse"
              autoComplete="current-password"
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
              required
            />
          </div>
          <button className={styles.bouton} type="submit" disabled={enCours}>
            {enCours ? t("pconnexion_enCours") : t("compte_seConnecter")}
          </button>
          <p style={{ marginTop: "12px", fontSize: "0.875rem", color: "var(--color-texte-muted)" }}>
            {t("pconnexion_identifiantsNote")}
          </p>
        </form>
      </div>
    </div>
  );
}
