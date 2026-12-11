"use client";

import { useEffect, useRef, useState } from "react";
import { AdminShell } from "../AdminShell";
import { api, ApiError } from "../../lib/api";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { SelecteurAccent } from "../../components/ThemeAccent";
import styles from "./page.module.css";

interface PlatformSettings {
  address?: string | null;
  website?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  whatsappLink?: string | null;
  telegramLink?: string | null;
  tiktokUrl?: string | null;
  instagramUrl?: string | null;
  // Identité d'ELEGANZ elle-même sur les documents PDF qu'elle exporte
  // (20 nov. 2026, étalage du en-tête/pied de page personnalisés déjà
  // livré pour le portail Institution) — `address` ci-dessus existe déjà ;
  // formulaire séparé plus bas, même principe que le bloc fiscal.
  logoUrl?: string | null;
  headerNote?: string | null;
  footerNote?: string | null;
  photoSearchEnabled?: boolean;
  adStudioEnabled?: boolean;
  notificationsInAppEnabled?: boolean;
  notificationsEmailEnabled?: boolean;
  notificationsSmsEnabled?: boolean;
  // Ajouté le 16 nov. 2026 (chantier relances/recouvrement, revu le même
  // jour pour cohérence) — pair exact d'Email/SMS ci-dessus : les trois
  // réglages sont lus ensemble par NotificationsService.notifierMulticanal,
  // utilisée aujourd'hui uniquement pour les relances de facturation.
  notificationsWhatsappEnabled?: boolean;
  chatWidgetEnabled?: boolean;
  // Paiement échelonné (26 nov. 2026) — interrupteur global, voir le
  // commentaire sur PlatformSettings.paiementEchelonneActivePlateforme dans
  // schema.prisma. `false` par défaut.
  paiementEchelonneActivePlateforme?: boolean;
  // Identité fiscale d'ELEGANZ en tant que société (16 oct. 2026, commit
  // c819cb8) — champs déjà en base et déjà consommés par le dossier crédit
  // plateforme et le rapport annuel (admin-finance.service.ts,
  // rapport-annuel.service.ts), mais sans AUCUN formulaire pour les
  // renseigner jusqu'ici (audit du 18 oct. 2026, point 3). Le PATCH
  // /admin/platform-settings les acceptait déjà — seul l'écran manquait.
  platformFiscalLegalName?: string | null;
  platformFiscalIdNumber?: string | null;
  // RCCM distinct du NIF (13 nov. 2026, signalement point 4 : "pour les
  // identité fiscale prevoyez des champs à completer même dans les
  // parametres") — platformFiscalIdNumber combinait jusqu'ici NIU/RCCM dans
  // un seul champ, alors que le NIF et le RCCM sont deux identifiants
  // distincts en RDC, exigés séparément sur la plupart des déclarations.
  platformFiscalRccm?: string | null;
  platformFiscalAddress?: string | null;
  platformFiscalRegime?: string | null;
  platformFoundedAt?: string | null;
}

const CLES_FONCTIONNALITES_IA: { cle: "photoSearchEnabled" | "adStudioEnabled"; labelCle: string; descriptionCle: string }[] = [
  {
    cle: "photoSearchEnabled",
    labelCle: "admparam_iaPhotoLabel",
    descriptionCle: "admparam_iaPhotoDescription",
  },
  {
    cle: "adStudioEnabled",
    labelCle: "admparam_iaStudioLabel",
    descriptionCle: "admparam_iaStudioDescription",
  },
];

type ChampTexte = Exclude<
  keyof PlatformSettings,
  | "photoSearchEnabled"
  | "adStudioEnabled"
  | "notificationsInAppEnabled"
  | "notificationsEmailEnabled"
  | "notificationsSmsEnabled"
  | "notificationsWhatsappEnabled"
  | "chatWidgetEnabled"
  | "paiementEchelonneActivePlateforme"
>;

const CLES_CANAUX_NOTIFICATION: {
  cle: "notificationsInAppEnabled" | "notificationsEmailEnabled" | "notificationsSmsEnabled" | "notificationsWhatsappEnabled";
  labelCle: string;
  descriptionCle: string;
}[] = [
  {
    cle: "notificationsInAppEnabled",
    labelCle: "admparam_canalInAppLabel",
    descriptionCle: "admparam_canalInAppDescription",
  },
  {
    cle: "notificationsEmailEnabled",
    labelCle: "admparam_canalEmailLabel",
    descriptionCle: "admparam_canalEmailDescription",
  },
  {
    cle: "notificationsSmsEnabled",
    labelCle: "admparam_canalSmsLabel",
    descriptionCle: "admparam_canalSmsDescription",
  },
  {
    cle: "notificationsWhatsappEnabled",
    labelCle: "admparam_canalWhatsappLabel",
    descriptionCle: "admparam_canalWhatsappDescription",
  },
];

// Champs texte de l'identité fiscale ELEGANZ (18 oct. 2026, audit du 18
// oct. 2026, point 3) — formulaire séparé du bloc "Coordonnées & réseaux
// sociaux" ci-dessous, avec son propre bouton d'enregistrement, pour ne
// jamais mélanger les deux PATCH dans la même soumission.
const CLES_CHAMPS_FISCAL: { cle: "platformFiscalLegalName" | "platformFiscalIdNumber" | "platformFiscalRccm" | "platformFiscalAddress" | "platformFiscalRegime"; labelCle: string; placeholder: string }[] = [
  { cle: "platformFiscalLegalName", labelCle: "admparam_fiscalRaisonSociale", placeholder: "Ex. ELEGANZ SARL" },
  { cle: "platformFiscalIdNumber", labelCle: "admparam_fiscalNumeroId", placeholder: "Ex. 01-234-N56789Q" },
  { cle: "platformFiscalRccm", labelCle: "admparam_fiscalRccm", placeholder: "Ex. CD/KNG/RCCM/24-B-00123" },
  { cle: "platformFiscalAddress", labelCle: "admparam_fiscalAdresse", placeholder: "Ex. Siège social — Kinshasa" },
  { cle: "platformFiscalRegime", labelCle: "admparam_fiscalRegime", placeholder: "Ex. Régime du réel" },
];

const CLES_CHAMPS: { cle: ChampTexte; labelCle: string; placeholder: string }[] = [
  { cle: "address", labelCle: "param_labelAdresse", placeholder: "Ex. 12 Avenue du Commerce, Gombe, Kinshasa" },
  { cle: "website", labelCle: "admparam_labelSiteWeb", placeholder: "https://eleganz-production.up.railway.app" },
  { cle: "supportEmail", labelCle: "admparam_labelEmailClientele", placeholder: "support@eleganz.cd" },
  { cle: "supportPhone", labelCle: "admparam_labelNumeroContact", placeholder: "+243 81 234 5678" },
  { cle: "whatsappLink", labelCle: "admparam_labelLienWhatsapp", placeholder: "https://wa.me/243812345678" },
  { cle: "telegramLink", labelCle: "admparam_labelLienTelegram", placeholder: "https://t.me/eleganz" },
  { cle: "tiktokUrl", labelCle: "admparam_labelTiktok", placeholder: "https://tiktok.com/@eleganz" },
  { cle: "instagramUrl", labelCle: "admparam_labelInstagram", placeholder: "https://instagram.com/eleganz" },
];

interface Compte {
  fullName: string;
  email: string | null;
  phone: string | null;
  // 30 nov. 2026 (retour propriétaire — thème de couleur personnel) : voir
  // ThemeAccent.tsx.
  themeAccent?: string | null;
}

function ParametresContent() {
  const { t } = useLocale();
  const [valeurs, setValeurs] = useState<PlatformSettings>({});
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [enregistrement, setEnregistrement] = useState(false);

  // Mon compte personnel (demande du 16 oct. 2026, point 2) — identité de
  // l'administrateur connecté, distincte des paramètres de la plateforme
  // ci-dessous.
  const [compte, setCompte] = useState<Compte | null>(null);
  const [editionCompte, setEditionCompte] = useState(false);
  const [nomEdite, setNomEdite] = useState("");
  const [emailEdite, setEmailEdite] = useState("");
  const [telephoneEdite, setTelephoneEdite] = useState("");
  const [enregistrementCompte, setEnregistrementCompte] = useState(false);
  const [erreurCompte, setErreurCompte] = useState<string | null>(null);

  // Changement de mot de passe (demande du 10 nov. 2026, point 3) — même
  // route/vérification que côté Gestion (AuthService.changePassword, commun
  // à tout compte ELEGANZ, y compris admin).
  const [editionMotDePasse, setEditionMotDePasse] = useState(false);
  const [motDePasseActuel, setMotDePasseActuel] = useState("");
  const [motDePasseNouveau, setMotDePasseNouveau] = useState("");
  const [motDePasseConfirmation, setMotDePasseConfirmation] = useState("");
  const [enregistrementMotDePasse, setEnregistrementMotDePasse] = useState(false);
  const [erreurMotDePasse, setErreurMotDePasse] = useState<string | null>(null);
  const [confirmationMotDePasse, setConfirmationMotDePasse] = useState<string | null>(null);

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

  useEffect(() => {
    api.get<Compte>("/auth/me").then(setCompte).catch(() => {
      // Non bloquant : sans ces infos, les autres sections restent utilisables.
    });
  }, []);

  function ouvrirEditionCompte() {
    setNomEdite(compte?.fullName ?? "");
    setEmailEdite(compte?.email ?? "");
    setTelephoneEdite(compte?.phone ?? "");
    setErreurCompte(null);
    setEditionCompte(true);
  }

  async function enregistrerCompte(e: React.FormEvent) {
    e.preventDefault();
    setEnregistrementCompte(true);
    setErreurCompte(null);
    try {
      const miseAJour = await api.patch<Compte>("/auth/me", {
        fullName: nomEdite.trim() || undefined,
        email: emailEdite.trim() || undefined,
        phone: telephoneEdite.trim() || undefined,
      });
      setCompte(miseAJour);
      setEditionCompte(false);
    } catch (err) {
      setErreurCompte(err instanceof ApiError ? err.message : t("profil_erreurEnregistrement"));
    } finally {
      setEnregistrementCompte(false);
    }
  }

  useEffect(() => {
    api
      .get<PlatformSettings>("/admin/platform-settings")
      .then(setValeurs)
      .catch((err) => setErreur(err instanceof ApiError ? err.message : t("cpt_erreur")))
      .finally(() => setChargement(false));
  }, [t]);

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setEnregistrement(true);
    setErreur(null);
    setConfirmation(null);
    try {
      // Correctif du 11 déc. 2026 (retour propriétaire : l'adresse éditée
      // ici ne se répercutait jamais dans le pied de page) — ce PATCH
      // envoyait auparavant TOUT l'état `valeurs`, qui contient en réalité
      // la ligne PlatformSettings complète (tarifs livreur/Secourable,
      // Boost, commissions…), pas seulement les 8 champs affichés par ce
      // formulaire — contrairement à enregistrerFiscal()/enregistrerIdentite()
      // ci-dessous, qui ciblent déjà explicitement leurs propres champs.
      // Plusieurs de ces champs tarifaires sont des `Decimal` Prisma
      // toujours renseignés (valeur par défaut en base) et renvoyés par le
      // GET comme des CHAÎNES ("10", pas 10) — `@IsNumber()` côté API les
      // rejetait donc systématiquement, faisant échouer tout le PATCH (y
      // compris l'adresse) à chaque enregistrement. Voir aussi le
      // correctif `@Type(() => Number)` dans UpdatePlatformSettingsDto.
      const resultat = await api.patch<PlatformSettings>("/admin/platform-settings", {
        address: valeurs.address,
        website: valeurs.website,
        supportEmail: valeurs.supportEmail,
        supportPhone: valeurs.supportPhone,
        whatsappLink: valeurs.whatsappLink,
        telegramLink: valeurs.telegramLink,
        tiktokUrl: valeurs.tiktokUrl,
        instagramUrl: valeurs.instagramUrl,
      });
      setValeurs(resultat);
      setConfirmation(t("admparam_confirmationEnregistrement"));
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("admparam_enregistrementImpossible"));
    } finally {
      setEnregistrement(false);
    }
  }

  // Identité fiscale ELEGANZ (18 oct. 2026, audit du 18 oct. 2026, point 3)
  // — formulaire et PATCH séparés du bloc "Coordonnées & réseaux sociaux"
  // ci-dessus, pour ne jamais mélanger les deux soumissions.
  const [enregistrementFiscal, setEnregistrementFiscal] = useState(false);
  const [erreurFiscal, setErreurFiscal] = useState<string | null>(null);
  const [confirmationFiscal, setConfirmationFiscal] = useState<string | null>(null);

  async function enregistrerFiscal(e: React.FormEvent) {
    e.preventDefault();
    setEnregistrementFiscal(true);
    setErreurFiscal(null);
    setConfirmationFiscal(null);
    try {
      const resultat = await api.patch<PlatformSettings>("/admin/platform-settings", {
        platformFiscalLegalName: valeurs.platformFiscalLegalName,
        platformFiscalIdNumber: valeurs.platformFiscalIdNumber,
        platformFiscalRccm: valeurs.platformFiscalRccm,
        platformFiscalAddress: valeurs.platformFiscalAddress,
        platformFiscalRegime: valeurs.platformFiscalRegime,
        platformFoundedAt: valeurs.platformFoundedAt,
      });
      setValeurs(resultat);
      setConfirmationFiscal(t("admparam_confirmationEnregistrement"));
    } catch (err) {
      setErreurFiscal(err instanceof ApiError ? err.message : t("admparam_enregistrementImpossible"));
    } finally {
      setEnregistrementFiscal(false);
    }
  }

  // Identité ELEGANZ sur les documents PDF (20 nov. 2026) — formulaire et
  // PATCH séparés du bloc "Coordonnées & réseaux sociaux" et du bloc
  // fiscal ci-dessus, même principe (ne jamais mélanger plusieurs
  // soumissions dans un même état).
  const [enregistrementIdentite, setEnregistrementIdentite] = useState(false);
  const [erreurIdentite, setErreurIdentite] = useState<string | null>(null);
  const [confirmationIdentite, setConfirmationIdentite] = useState<string | null>(null);
  const [televersementLogoEnCours, setTeleversementLogoEnCours] = useState(false);
  const inputLogoRef = useRef<HTMLInputElement>(null);

  async function televerserLogo(fichier: File) {
    setTeleversementLogoEnCours(true);
    setErreurIdentite(null);
    try {
      const { uploadUrl, publicUrl } = await api.post<{ uploadUrl: string; publicUrl: string }>(
        "/admin/platform-settings/logo-upload-url",
        { contentType: fichier.type },
      );
      const envoi = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": fichier.type },
        body: fichier,
      });
      if (!envoi.ok) {
        throw new Error(t("admparam_erreurEnvoiLogoReseau"));
      }
      setValeurs((v) => ({ ...v, logoUrl: publicUrl }));
    } catch (err) {
      // Même distinction que (gestion)/parametres et institution/parametres
      // (televerserLogo) : fetch vers le stockage objet échoue en
      // TypeError dès que la requête n'atteint jamais le serveur (CORS,
      // réseau, URL expirée).
      if (err instanceof TypeError) {
        setErreurIdentite(t("admparam_erreurEnvoiLogoReseau"));
      } else {
        setErreurIdentite(err instanceof ApiError || err instanceof Error ? err.message : t("admparam_erreurEnvoiLogo"));
      }
    } finally {
      setTeleversementLogoEnCours(false);
    }
  }

  async function enregistrerIdentite(e: React.FormEvent) {
    e.preventDefault();
    setEnregistrementIdentite(true);
    setErreurIdentite(null);
    setConfirmationIdentite(null);
    try {
      const resultat = await api.patch<PlatformSettings>("/admin/platform-settings", {
        logoUrl: valeurs.logoUrl,
        headerNote: valeurs.headerNote,
        footerNote: valeurs.footerNote,
      });
      setValeurs(resultat);
      setConfirmationIdentite(t("admparam_confirmationEnregistrement"));
    } catch (err) {
      setErreurIdentite(err instanceof ApiError ? err.message : t("admparam_enregistrementImpossible"));
    } finally {
      setEnregistrementIdentite(false);
    }
  }

  if (chargement) return <p>{t("commun_chargement")}</p>;

  return (
    <div>
      <h1 className={styles.titre}>{t("admparam_titre")}</h1>
      <p className={styles.sousTitre}>{t("admparam_sousTitre")}</p>

      <h2 className={styles.titreSection}>{t("profil_informationsCompte")}</h2>
      {editionCompte ? (
        <form
          className={styles.formulaire}
          onSubmit={enregistrerCompte}
          style={{ marginBottom: "var(--espace-5)" }}
        >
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
            <input value={telephoneEdite} onChange={(e) => setTelephoneEdite(e.target.value)} placeholder={t("profil_placeholderTelephone")} />
          </div>
          {erreurCompte && <p className={styles.erreur}>{erreurCompte}</p>}
          <div style={{ display: "flex", gap: "var(--espace-3)" }}>
            <button className={styles.boutonEnregistrer} type="submit" disabled={enregistrementCompte}>
              {enregistrementCompte ? t("profil_enregistrementEnCours") : t("action_enregistrer")}
            </button>
            <button className={styles.boutonEnregistrer} type="button" onClick={() => setEditionCompte(false)}>
              {t("action_annuler")}
            </button>
          </div>
        </form>
      ) : (
        <div style={{ marginBottom: "var(--espace-5)" }}>
          <p>{t("activites_nom")} : {compte?.fullName ?? "…"}</p>
          <p>{t("profil_email")} : {compte?.email ?? t("profil_nonRenseigne")}</p>
          <p>{t("profil_telephone")} : {compte?.phone ?? t("profil_nonRenseigne")}</p>
          <button className={styles.boutonEnregistrer} onClick={ouvrirEditionCompte}>
            {t("profil_modifier")}
          </button>
        </div>
      )}
      <SelecteurAccent valeurActuelle={compte?.themeAccent} />

      <h2 className={styles.titreSection}>{t("profil_motDePasseTitre")}</h2>
      {confirmationMotDePasse && !editionMotDePasse && (
        <p className={styles.confirmation}>{confirmationMotDePasse}</p>
      )}
      {editionMotDePasse ? (
        <form
          className={styles.formulaire}
          onSubmit={enregistrerMotDePasse}
          style={{ marginBottom: "var(--espace-5)" }}
        >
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
          {erreurMotDePasse && <p className={styles.erreur}>{erreurMotDePasse}</p>}
          <div style={{ display: "flex", gap: "var(--espace-3)" }}>
            <button className={styles.boutonEnregistrer} type="submit" disabled={enregistrementMotDePasse}>
              {enregistrementMotDePasse ? t("profil_motDePasseEnCours") : t("action_enregistrer")}
            </button>
            <button className={styles.boutonEnregistrer} type="button" onClick={() => setEditionMotDePasse(false)}>
              {t("action_annuler")}
            </button>
          </div>
        </form>
      ) : (
        <div style={{ marginBottom: "var(--espace-5)" }}>
          <button className={styles.boutonEnregistrer} onClick={ouvrirEditionMotDePasse}>
            {t("profil_motDePasseModifier")}
          </button>
        </div>
      )}

      {/* Titre ajouté le 11 déc. 2026 (retour propriétaire : modification de
          l'adresse non répercutée dans le pied de page) — ce formulaire
          n'avait jusqu'ici AUCUN titre de section, contrairement à "Identité
          fiscale ELEGANZ" juste en dessous qui, elle, en a un bien visible.
          Voir le commentaire sur admparam_titreCoordonnees dans
          translations.ts : cette absence faisait confondre les deux champs
          "Adresse" (celui-ci, lu par Footer.tsx, et platformFiscalAddress
          plus bas, réservé aux documents officiels). */}
      <h2 className={styles.titreSection}>{t("admparam_titreCoordonnees")}</h2>
      <p className={styles.sousTitre}>{t("admparam_sousTitreCoordonnees")}</p>
      {erreur && <p className={styles.erreur}>{erreur}</p>}
      {confirmation && <p className={styles.confirmation}>{confirmation}</p>}

      <form className={styles.formulaire} onSubmit={enregistrer}>
        {CLES_CHAMPS.map((champ) => (
          <div className={styles.champ} key={champ.cle}>
            <label htmlFor={champ.cle}>{t(champ.labelCle)}</label>
            <input
              id={champ.cle}
              value={valeurs[champ.cle] ?? ""}
              onChange={(e) => setValeurs((v) => ({ ...v, [champ.cle]: e.target.value }))}
              placeholder={champ.placeholder}
            />
          </div>
        ))}
        <button className={styles.boutonEnregistrer} type="submit" disabled={enregistrement}>
          {enregistrement ? t("admparam_enregistrementEnCours") : t("action_enregistrer")}
        </button>
      </form>

      <h2 className={styles.titreSection}>{t("admparam_titreFiscal")}</h2>
      <p className={styles.sousTitre}>{t("admparam_fiscalSousTitre")}</p>
      {erreurFiscal && <p className={styles.erreur}>{erreurFiscal}</p>}
      {confirmationFiscal && <p className={styles.confirmation}>{confirmationFiscal}</p>}
      <form className={styles.formulaire} onSubmit={enregistrerFiscal}>
        {CLES_CHAMPS_FISCAL.map((champ) => (
          <div className={styles.champ} key={champ.cle}>
            <label htmlFor={champ.cle}>{t(champ.labelCle)}</label>
            <input
              id={champ.cle}
              value={valeurs[champ.cle] ?? ""}
              onChange={(e) => setValeurs((v) => ({ ...v, [champ.cle]: e.target.value }))}
              placeholder={champ.placeholder}
            />
          </div>
        ))}
        <div className={styles.champ}>
          <label htmlFor="platformFoundedAt">{t("admparam_fiscalDateCreation")}</label>
          <input
            id="platformFoundedAt"
            type="date"
            value={valeurs.platformFoundedAt ? valeurs.platformFoundedAt.slice(0, 10) : ""}
            onChange={(e) => setValeurs((v) => ({ ...v, platformFoundedAt: e.target.value || null }))}
          />
        </div>
        <button className={styles.boutonEnregistrer} type="submit" disabled={enregistrementFiscal}>
          {enregistrementFiscal ? t("admparam_enregistrementEnCours") : t("action_enregistrer")}
        </button>
      </form>

      <h2 className={styles.titreSection}>{t("admparam_titreIdentiteDocuments")}</h2>
      <p className={styles.sousTitre}>{t("admparam_identiteDocumentsSousTitre")}</p>
      {erreurIdentite && <p className={styles.erreur}>{erreurIdentite}</p>}
      {confirmationIdentite && <p className={styles.confirmation}>{confirmationIdentite}</p>}
      <form className={styles.formulaire} onSubmit={enregistrerIdentite}>
        <div className={styles.champ}>
          <label htmlFor="logoUrl">{t("admparam_labelLogo")}</label>
          <input
            id="logoUrl"
            value={valeurs.logoUrl ?? ""}
            onChange={(e) => setValeurs((v) => ({ ...v, logoUrl: e.target.value }))}
            placeholder="https://…/logo.png"
            maxLength={500}
          />
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--espace-3)", marginTop: "var(--espace-1)" }}>
            <button
              type="button"
              className={styles.boutonSecondaire}
              disabled={televersementLogoEnCours}
              onClick={() => inputLogoRef.current?.click()}
            >
              {televersementLogoEnCours ? t("admparam_televersementLogoEnCours") : t("admparam_televerserLogo")}
            </button>
            <input
              ref={inputLogoRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              style={{ display: "none" }}
              disabled={televersementLogoEnCours}
              onChange={(e) => {
                const fichier = e.target.files?.[0];
                e.target.value = "";
                if (fichier) televerserLogo(fichier);
              }}
            />
            {valeurs.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={valeurs.logoUrl} alt="" className={styles.logoApercu} />
            )}
          </div>
        </div>
        <div className={styles.champ}>
          <label htmlFor="headerNote">{t("admparam_labelEnTete")}</label>
          <input
            id="headerNote"
            value={valeurs.headerNote ?? ""}
            onChange={(e) => setValeurs((v) => ({ ...v, headerNote: e.target.value }))}
            placeholder={t("admparam_placeholderEnTete")}
            maxLength={300}
          />
        </div>
        <div className={styles.champ}>
          <label htmlFor="footerNote">{t("admparam_labelPiedPage")}</label>
          <textarea
            id="footerNote"
            value={valeurs.footerNote ?? ""}
            onChange={(e) => setValeurs((v) => ({ ...v, footerNote: e.target.value }))}
            rows={2}
            placeholder={t("admparam_placeholderPiedPage")}
            maxLength={300}
          />
        </div>
        <button className={styles.boutonEnregistrer} type="submit" disabled={enregistrementIdentite}>
          {enregistrementIdentite ? t("admparam_enregistrementEnCours") : t("action_enregistrer")}
        </button>
      </form>

      <h2 className={styles.titreSection}>{t("admparam_titreChatbox")}</h2>
      <p className={styles.sousTitre}>{t("admparam_chatboxSousTitre")}</p>
      <div className={styles.listeBascules}>
        <label className={styles.bascule}>
          <input
            type="checkbox"
            checked={Boolean(valeurs.chatWidgetEnabled)}
            onChange={async (e) => {
              const coche = e.target.checked;
              setValeurs((v) => ({ ...v, chatWidgetEnabled: coche }));
              try {
                const resultat = await api.patch<PlatformSettings>("/admin/platform-settings", {
                  chatWidgetEnabled: coche,
                });
                setValeurs(resultat);
              } catch (err) {
                setErreur(err instanceof ApiError ? err.message : t("admparam_enregistrementImpossible"));
              }
            }}
          />
          <div>
            <div className={styles.basculeLabel}>{t("admparam_afficherBulleChat")}</div>
            <div className={styles.basculeDescription}>{t("admparam_activeeParDefaut")}</div>
          </div>
        </label>
      </div>

      <h2 className={styles.titreSection}>{t("admparam_titreEchelonne")}</h2>
      <p className={styles.sousTitre}>{t("admparam_echelonneSousTitre")}</p>
      <div className={styles.listeBascules}>
        <label className={styles.bascule}>
          <input
            type="checkbox"
            checked={Boolean(valeurs.paiementEchelonneActivePlateforme)}
            onChange={async (e) => {
              const coche = e.target.checked;
              setValeurs((v) => ({ ...v, paiementEchelonneActivePlateforme: coche }));
              try {
                const resultat = await api.patch<PlatformSettings>("/admin/platform-settings", {
                  paiementEchelonneActivePlateforme: coche,
                });
                setValeurs(resultat);
              } catch (err) {
                setErreur(err instanceof ApiError ? err.message : t("admparam_enregistrementImpossible"));
              }
            }}
          />
          <div>
            <div className={styles.basculeLabel}>{t("admparam_activerEchelonnePlateforme")}</div>
            <div className={styles.basculeDescription}>{t("admparam_echelonneDesactiveParDefaut")}</div>
          </div>
        </label>
      </div>

      <h2 className={styles.titreSection}>{t("nav_notifications")}</h2>
      <p className={styles.sousTitre}>{t("admparam_notificationsSousTitre")}</p>
      <div className={styles.listeBascules}>
        {CLES_CANAUX_NOTIFICATION.map((canal) => (
          <label className={styles.bascule} key={canal.cle}>
            <input
              type="checkbox"
              checked={Boolean(valeurs[canal.cle])}
              onChange={async (e) => {
                const coche = e.target.checked;
                setValeurs((v) => ({ ...v, [canal.cle]: coche }));
                try {
                  const resultat = await api.patch<PlatformSettings>("/admin/platform-settings", {
                    [canal.cle]: coche,
                  });
                  setValeurs(resultat);
                } catch (err) {
                  setErreur(err instanceof ApiError ? err.message : t("admparam_enregistrementImpossible"));
                }
              }}
            />
            <div>
              <div className={styles.basculeLabel}>{t(canal.labelCle)}</div>
              <div className={styles.basculeDescription}>{t(canal.descriptionCle)}</div>
            </div>
          </label>
        ))}
      </div>

      <h2 className={styles.titreSection}>{t("admparam_titreFonctionnalitesIA")}</h2>
      <p className={styles.sousTitre}>{t("admparam_iaSousTitre")}</p>
      <div className={styles.listeBascules}>
        {CLES_FONCTIONNALITES_IA.map((f) => (
          <label className={styles.bascule} key={f.cle}>
            <input
              type="checkbox"
              checked={Boolean(valeurs[f.cle])}
              onChange={async (e) => {
                const coche = e.target.checked;
                setValeurs((v) => ({ ...v, [f.cle]: coche }));
                try {
                  const resultat = await api.patch<PlatformSettings>("/admin/platform-settings", {
                    [f.cle]: coche,
                  });
                  setValeurs(resultat);
                } catch (err) {
                  setErreur(err instanceof ApiError ? err.message : t("admparam_enregistrementImpossible"));
                }
              }}
            />
            <div>
              <div className={styles.basculeLabel}>{t(f.labelCle)}</div>
              <div className={styles.basculeDescription}>{t(f.descriptionCle)}</div>
            </div>
          </label>
        ))}
      </div>
    </div>
  );
}

export default function AdminParametresPage() {
  return (
    <AdminShell>
      <ParametresContent />
    </AdminShell>
  );
}
