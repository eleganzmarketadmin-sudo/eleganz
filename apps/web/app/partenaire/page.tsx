"use client";

import { useEffect, useState } from "react";
import { PartenaireShell } from "./PartenaireShell";
import { api } from "../lib/api";
import { useLocale } from "../lib/i18n/LocaleContext";
import styles from "./page.module.css";

interface ProfilPartenaire {
  companyName: string | null;
  paymentTermsDays: number | null;
  user: { fullName: string; email: string | null };
  shop: { id: string; name: string; slug: string };
}

// Tableau de bord du portail partenaires (7 déc. 2026, 4ᵉ volet) — point
// d'entrée après connexion, avec les 4 raccourcis vers les capacités
// demandées : accéder aux produits, demander une proforma/commander,
// confirmer une commande, et échanger par messages avec la boutique (voir
// (gestion)/partenaires/page.tsx côté création du compte).
function TableauDeBordContent() {
  const { t } = useLocale();
  const [profil, setProfil] = useState<ProfilPartenaire | null>(null);

  useEffect(() => {
    api
      .get<ProfilPartenaire>("/partner-portal/me")
      .then(setProfil)
      .catch(() => {
        // Non bloquant ici : PartenaireShell affiche déjà l'écran d'erreur
        // approprié si /partner-portal/me échoue (404/403).
      });
  }, []);

  return (
    <div className={styles.cadre}>
      <h1 className={styles.titre}>{t("ptab_titre")}</h1>
      <p className={styles.sousTitre}>
        {profil ? t("ptab_sousTitre").replace("{{boutique}}", profil.shop.name) : t("commun_chargement")}
      </p>

      <div className={styles.grille}>
        <a className={styles.carte} href="/partenaire/catalogue">
          <div className={styles.carteIcone}>🛍️</div>
          <div className={styles.carteTitre}>{t("pshell_nav_catalogue")}</div>
          <div className={styles.carteTexte}>{t("ptab_catalogueTexte")}</div>
        </a>
        <a className={styles.carte} href="/partenaire/commandes">
          <div className={styles.carteIcone}>📦</div>
          <div className={styles.carteTitre}>{t("pshell_nav_commandes")}</div>
          <div className={styles.carteTexte}>{t("ptab_commandesTexte")}</div>
        </a>
        <a className={styles.carte} href="/partenaire/panier">
          <div className={styles.carteIcone}>🧺</div>
          <div className={styles.carteTitre}>{t("pshell_nav_panier")}</div>
          <div className={styles.carteTexte}>{t("ptab_panierTexte")}</div>
        </a>
        <a className={styles.carte} href="/partenaire/messagerie">
          <div className={styles.carteIcone}>💬</div>
          <div className={styles.carteTitre}>{t("nav_messagerie")}</div>
          <div className={styles.carteTexte}>{t("ptab_messagerieTexte")}</div>
        </a>
      </div>

      {profil && (
        <div className={styles.info}>
          <dl>
            <dt>{t("gpart_labelEntreprise")}</dt>
            <dd>{profil.companyName ?? "—"}</dd>
            <dt>{t("gpart_colDelaiPaiement")}</dt>
            <dd>
              {profil.paymentTermsDays != null
                ? t("gpart_joursNet").replace("{n}", String(profil.paymentTermsDays))
                : t("ptab_delaiPaiementAucun")}
            </dd>
          </dl>
        </div>
      )}
    </div>
  );
}

export default function TableauDeBordPartenairePage() {
  return (
    <PartenaireShell>
      <TableauDeBordContent />
    </PartenaireShell>
  );
}
