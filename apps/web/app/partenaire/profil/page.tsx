"use client";

import { useEffect, useState } from "react";
import { PartenaireShell } from "../PartenaireShell";
import { api, ApiError } from "../../lib/api";
import { useLocale } from "../../lib/i18n/LocaleContext";
import styles from "./page.module.css";

interface Compte {
  fullName: string;
  email: string | null;
  phone: string | null;
}

// Page "Mon compte" du portail partenaire (7 déc. 2026, retour propriétaire
// — "le mot de passe est la propriété du partenaire quoi que créé par la
// boutique") : jusqu'ici ce portail n'avait AUCUNE page d'identité
// personnelle (même trou que ComptablePortal avant profil/page.tsx) et donc
// aucun moyen pour le partenaire de changer lui-même le mot de passe généré
// à sa création par la boutique (voir PartnersService.create) — il restait
// dépendant d'une boutique pour le réinitialiser (PartnersController), ce
// qui maximisait les oublis. Même endpoint /auth/me (+ /auth/me/password)
// que les autres espaces : le compte ELEGANZ est commun à tous, cette
// capacité existait déjà côté API, seul le portail partenaire n'exposait
// aucune des deux. Voir aussi le lien "mot de passe oublié" désormais ajouté
// à partenaire/connexion/page.tsx — les deux ensemble couvrent "je veux le
// changer" (ici, connecté) et "je l'ai perdu" (avant connexion).
function ProfilContent() {
  const { t } = useLocale();
  const [compte, setCompte] = useState<Compte | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const [edition, setEdition] = useState(false);
  const [nomEdite, setNomEdite] = useState("");
  const [emailEdite, setEmailEdite] = useState("");
  const [telephoneEdite, setTelephoneEdite] = useState("");
  const [enregistrement, setEnregistrement] = useState(false);

  // Changement de mot de passe — même mécanique que (gestion)/parametres
  // (AuthService.changePassword, exige l'ancien mot de passe revérifié côté
  // API) : un partenaire qui connaît encore son mot de passe actuel (celui
  // généré par la boutique, ou un précédent déjà choisi) peut désormais en
  // choisir un à lui, sans dépendre de sa boutique.
  const [editionMotDePasse, setEditionMotDePasse] = useState(false);
  const [motDePasseActuel, setMotDePasseActuel] = useState("");
  const [motDePasseNouveau, setMotDePasseNouveau] = useState("");
  const [motDePasseConfirmation, setMotDePasseConfirmation] = useState("");
  const [enregistrementMotDePasse, setEnregistrementMotDePasse] = useState(false);
  const [erreurMotDePasse, setErreurMotDePasse] = useState<string | null>(null);
  const [confirmationMotDePasse, setConfirmationMotDePasse] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Compte>("/auth/me")
      .then(setCompte)
      .catch((err) => setErreur(err instanceof ApiError ? err.message : t("cpt_erreur")))
      .finally(() => setChargement(false));
  }, [t]);

  function ouvrirEdition() {
    setNomEdite(compte?.fullName ?? "");
    setEmailEdite(compte?.email ?? "");
    setTelephoneEdite(compte?.phone ?? "");
    setErreur(null);
    setEdition(true);
  }

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setEnregistrement(true);
    setErreur(null);
    try {
      const miseAJour = await api.patch<Compte>("/auth/me", {
        fullName: nomEdite.trim() || undefined,
        email: emailEdite.trim() || undefined,
        phone: telephoneEdite.trim() || undefined,
      });
      setCompte(miseAJour);
      setEdition(false);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("profil_erreurEnregistrement"));
    } finally {
      setEnregistrement(false);
    }
  }

  function ouvrirEditionMotDePasse() {
    setMotDePasseActuel("");
    setMotDePasseNouveau("");
    setMotDePasseConfirmation("");
    setErreurMotDePasse(null);
    setConfirmationMotDePasse(null);
    setEditionMotDePasse(true);
  }

  async function enregistrerMotDePasse(e: React.FormEvent) {
    e.preventDefault();
    setErreurMotDePasse(null);
    if (motDePasseNouveau.length < 8) {
      setErreurMotDePasse(t("profil_motDePasseTropCourt"));
      return;
    }
    if (motDePasseNouveau !== motDePasseConfirmation) {
      setErreurMotDePasse(t("profil_motDePasseConfirmationIncorrecte"));
      return;
    }
    setEnregistrementMotDePasse(true);
    try {
      await api.patch("/auth/me/password", {
        currentPassword: motDePasseActuel,
        newPassword: motDePasseNouveau,
      });
      setConfirmationMotDePasse(t("profil_motDePasseConfirmationChangement"));
      setEditionMotDePasse(false);
      setMotDePasseActuel("");
      setMotDePasseNouveau("");
      setMotDePasseConfirmation("");
    } catch (err) {
      setErreurMotDePasse(
        err instanceof ApiError && err.statusCode === 401
          ? t("profil_motDePasseErreurActuel")
          : err instanceof ApiError
            ? err.message
            : t("profil_motDePasseErreurGenerique"),
      );
    } finally {
      setEnregistrementMotDePasse(false);
    }
  }

  if (chargement) return <p>{t("commun_chargement")}</p>;

  return (
    <div>
      <h1 className={styles.titre}>{t("profil_informationsCompte")}</h1>
      {erreur && <p className={styles.erreur}>{erreur}</p>}

      <div className={styles.carte}>
        {edition ? (
          <form className={styles.formulaire} onSubmit={enregistrer}>
            <div className={styles.champ}>
              <label>{t("activites_nom")}</label>
              <input value={nomEdite} onChange={(e) => setNomEdite(e.target.value)} />
            </div>
            <div className={styles.champ}>
              <label>{t("profil_email")}</label>
              <input type="email" value={emailEdite} onChange={(e) => setEmailEdite(e.target.value)} />
            </div>
            <div className={styles.champ}>
              <label>{t("profil_telephone")}</label>
              <input
                value={telephoneEdite}
                onChange={(e) => setTelephoneEdite(e.target.value)}
                placeholder={t("profil_placeholderTelephone")}
              />
            </div>
            <div style={{ display: "flex", gap: "var(--espace-3)" }}>
              <button className={styles.bouton} type="submit" disabled={enregistrement}>
                {enregistrement ? t("profil_enregistrementEnCours") : t("action_enregistrer")}
              </button>
              <button className={styles.boutonSecondaire} type="button" onClick={() => setEdition(false)}>
                {t("action_annuler")}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className={styles.ligne}>
              <span>{t("activites_nom")}</span>
              <span>{compte?.fullName ?? "…"}</span>
            </div>
            <div className={styles.ligne}>
              <span>{t("profil_email")}</span>
              <span>{compte?.email ?? t("profil_nonRenseigne")}</span>
            </div>
            <div className={styles.ligne}>
              <span>{t("profil_telephone")}</span>
              <span>{compte?.phone ?? t("profil_nonRenseigne")}</span>
            </div>
            <div style={{ marginTop: "var(--espace-3)" }}>
              <button className={styles.boutonSecondaire} onClick={ouvrirEdition}>
                {t("profil_modifier")}
              </button>
            </div>
          </>
        )}
      </div>

      <div className={styles.carte}>
        <h2 className={styles.sousTitre}>{t("profil_motDePasseTitre")}</h2>
        {confirmationMotDePasse && !editionMotDePasse && (
          <div className={styles.confirmation}>{confirmationMotDePasse}</div>
        )}
        {editionMotDePasse ? (
          <form className={styles.formulaire} onSubmit={enregistrerMotDePasse}>
            <div className={styles.champ}>
              <label>{t("profil_motDePasseActuel")}</label>
              <input
                type="password"
                autoComplete="current-password"
                value={motDePasseActuel}
                onChange={(e) => setMotDePasseActuel(e.target.value)}
              />
            </div>
            <div className={styles.champ}>
              <label>{t("profil_motDePasseNouveau")}</label>
              <input
                type="password"
                autoComplete="new-password"
                value={motDePasseNouveau}
                onChange={(e) => setMotDePasseNouveau(e.target.value)}
              />
            </div>
            <div className={styles.champ}>
              <label>{t("profil_motDePasseConfirmation")}</label>
              <input
                type="password"
                autoComplete="new-password"
                value={motDePasseConfirmation}
                onChange={(e) => setMotDePasseConfirmation(e.target.value)}
              />
            </div>
            {erreurMotDePasse && <div className={styles.erreur}>{erreurMotDePasse}</div>}
            <div style={{ display: "flex", gap: "var(--espace-3)" }}>
              <button className={styles.bouton} type="submit" disabled={enregistrementMotDePasse}>
                {enregistrementMotDePasse ? t("profil_motDePasseEnCours") : t("action_enregistrer")}
              </button>
              <button className={styles.boutonSecondaire} type="button" onClick={() => setEditionMotDePasse(false)}>
                {t("action_annuler")}
              </button>
            </div>
          </form>
        ) : (
          <button className={styles.boutonSecondaire} onClick={ouvrirEditionMotDePasse}>
            {t("profil_motDePasseModifier")}
          </button>
        )}
      </div>
    </div>
  );
}

export default function ProfilPartenairePage() {
  return (
    <PartenaireShell>
      <ProfilContent />
    </PartenaireShell>
  );
}
