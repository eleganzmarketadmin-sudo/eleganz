"use client";

import { useEffect, useState } from "react";
import { ProtectedGestionPage } from "../../components/ProtectedGestionPage";
import { useShop } from "../../lib/shop-context";
import { api, ApiError } from "../../lib/api";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { ouvrirPartageWhatsapp } from "../../lib/pdf";
import { normaliserNumeroWhatsapp } from "../../lib/telephone";
import styles from "./page.module.css";

// Partenaires d'affaires (7 déc. 2026, 4ᵉ volet — "créer les partenaires
// d'affaires (acheteur, entreprise) qui peuvent se connecter après être
// homologués ou promus par la boutique"). Même esprit que livreurs/page.tsx
// ("comme l'on crée les livreurs") : la boutique crée directement la fiche,
// sous sa propre responsabilité — sauf qu'ici un vrai compte ELEGANZ est créé
// (connexion possible), et qu'un mot de passe généré est renvoyé UNE SEULE
// fois pour que la boutique le transmette elle-même à son partenaire.
type NaturePartenaire = "ACHETEUR" | "FOURNISSEUR" | "LES_DEUX" | "AUTRE";

interface ShopPartner {
  id: string;
  companyName: string | null;
  nature: NaturePartenaire;
  phone: string | null;
  whatsapp: string | null;
  active: boolean;
  paymentTermsDays: number | null;
  notes: string | null;
  createdAt: string;
  user: { id: string; fullName: string; email: string | null };
}

interface IdentifiantsGeneres {
  email: string;
  fullName: string;
  contact: string | null;
  // null = compte ELEGANZ existant promu (7 déc. 2026, correctif "promouvoir
  // un compte existant") : aucun nouveau mot de passe n'a été généré, le
  // partenaire se connecte avec son mot de passe habituel — voir
  // PartnersService.create et compteExistantPromu ci-dessous.
  motDePasse: string | null;
  compteExistantPromu: boolean;
}

function PartenairesContent() {
  const { currentShop } = useShop();
  const { t } = useLocale();
  const [partenaires, setPartenaires] = useState<ShopPartner[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [identifiants, setIdentifiants] = useState<IdentifiantsGeneres | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [nature, setNature] = useState<NaturePartenaire>("ACHETEUR");
  const [paymentTermsDays, setPaymentTermsDays] = useState("");
  const [notes, setNotes] = useState("");
  const [ajoutEnCours, setAjoutEnCours] = useState(false);

  function recharger() {
    if (!currentShop) return;
    setChargement(true);
    api
      .get<ShopPartner[]>(`/shops/${currentShop.id}/partners`)
      .then(setPartenaires)
      .catch((err) =>
        setErreur(
          err instanceof ApiError && err.statusCode === 403
            ? // Distingue le 403 de rôle (ShopRoles) du 403 de bouquet
              // (RequiresGestionFeature("partenaires"), 7 déc. 2026, "Ajouter
              // ces nouvelles fonctionnalités aux bouquets") — seul ce
              // dernier contient le mot "bouquet" dans le message renvoyé
              // par ShopMembershipGuard (voir shop-membership.guard.ts).
              err.message.includes("bouquet")
              ? t("gpart_fonctionnaliteNonIncluse")
              : t("gpart_reservePersonnel")
            : err instanceof Error
              ? err.message
              : t("cmd_erreurGenerique"),
        ),
      )
      .finally(() => setChargement(false));
  }

  useEffect(recharger, [currentShop]);

  async function ajouter(e: React.FormEvent) {
    e.preventDefault();
    if (!currentShop || !fullName || !email) return;
    setAjoutEnCours(true);
    setErreur(null);
    setConfirmation(null);
    setIdentifiants(null);
    try {
      const resultat = await api.post<{
        partenaire: ShopPartner;
        motDePasseTemporaire: string | null;
        compteExistantPromu: boolean;
      }>(`/shops/${currentShop.id}/partners`, {
        fullName,
        email,
        phone: phone || undefined,
        whatsapp: whatsapp || undefined,
        companyName: companyName || undefined,
        nature,
        paymentTermsDays: paymentTermsDays ? Number(paymentTermsDays) : undefined,
        notes: notes || undefined,
      });
      setIdentifiants({
        email,
        fullName,
        contact: whatsapp || phone || null,
        motDePasse: resultat.motDePasseTemporaire,
        compteExistantPromu: resultat.compteExistantPromu,
      });
      setFullName("");
      setEmail("");
      setPhone("");
      setWhatsapp("");
      setCompanyName("");
      setNature("ACHETEUR");
      setPaymentTermsDays("");
      setNotes("");
      setConfirmation(t("gpart_partenaireAjoute"));
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gpart_ajoutImpossible"));
    } finally {
      setAjoutEnCours(false);
    }
  }

  async function basculerActif(p: ShopPartner) {
    if (!currentShop) return;
    setErreur(null);
    try {
      await api.patch(`/shops/${currentShop.id}/partners/${p.id}`, { active: !p.active });
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gpart_modificationImpossible"));
    }
  }

  // Changer la nature d'un partenaire existant (7 déc. 2026) — purement
  // informatif/classement, voir le commentaire sur ShopPartner.nature dans
  // schema.prisma : aucun effet sur le portail du partenaire.
  async function changerNature(p: ShopPartner, nouvelleNature: NaturePartenaire) {
    if (!currentShop) return;
    setErreur(null);
    try {
      await api.patch(`/shops/${currentShop.id}/partners/${p.id}`, { nature: nouvelleNature });
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gpart_modificationImpossible"));
    }
  }

  async function reinitialiserMotDePasse(p: ShopPartner) {
    if (!currentShop) return;
    setErreur(null);
    try {
      const resultat = await api.post<{ motDePasseTemporaire?: string }>(
        `/shops/${currentShop.id}/partners/${p.id}/reset-password`,
        {},
      );
      if (resultat.motDePasseTemporaire) {
        setIdentifiants({
          email: p.user.email ?? "",
          fullName: p.user.fullName,
          contact: p.whatsapp || p.phone || null,
          motDePasse: resultat.motDePasseTemporaire,
          compteExistantPromu: false,
        });
      }
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gpart_modificationImpossible"));
    }
  }

  function partagerParWhatsapp() {
    if (!identifiants?.contact) return;
    const fenetre = window.open("", "_blank");
    // Compte existant promu (7 déc. 2026) : pas de mot de passe à transmettre,
    // message dédié sans placeholder {motDePasse} — voir
    // gpart_messageWhatsappPromu.
    const message = identifiants.compteExistantPromu
      ? t("gpart_messageWhatsappPromu")
          .replace("{nom}", identifiants.fullName)
          .replace("{email}", identifiants.email)
          .replace("{lien}", `${window.location.origin}/partenaire/connexion`)
      : t("gpart_messageWhatsapp")
          .replace("{nom}", identifiants.fullName)
          .replace("{email}", identifiants.email)
          .replace("{motDePasse}", identifiants.motDePasse ?? "")
          .replace("{lien}", `${window.location.origin}/partenaire/connexion`);
    ouvrirPartageWhatsapp(fenetre, identifiants.contact, message);
  }

  return (
    <div>
      <h1 className={styles.titre}>{t("nav_partenaires")}</h1>
      {erreur && <div className={styles.erreur}>{erreur}</div>}
      {confirmation && !identifiants && <div className={styles.confirmation}>{confirmation}</div>}

      {identifiants && (
        <div className={styles.identifiants}>
          <p>
            <strong>
              {identifiants.compteExistantPromu ? t("gpart_compteExistantPromuTitre") : t("gpart_identifiantsTitre")}
            </strong>
          </p>
          <p>
            {t("gpart_identifiantsEmail")} <code>{identifiants.email}</code>
          </p>
          {identifiants.motDePasse ? (
            <>
              <p>
                {t("gpart_identifiantsMotDePasse")} <code>{identifiants.motDePasse}</code>
              </p>
              <p style={{ fontSize: "0.875rem", color: "#555" }}>{t("gpart_identifiantsNote")}</p>
            </>
          ) : (
            <p style={{ fontSize: "0.875rem", color: "#555" }}>{t("gpart_compteExistantPromuNote")}</p>
          )}
          {identifiants.contact && (
            <button className={styles.bouton} onClick={partagerParWhatsapp} style={{ marginTop: "8px" }}>
              {t("gpart_partagerWhatsapp")}
            </button>
          )}
        </div>
      )}

      <form className={styles.formulaire} onSubmit={ajouter}>
        <div className={styles.champ}>
          <label htmlFor="fullName">{t("gpart_labelNom")}</label>
          <input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
        </div>
        <div className={styles.champ}>
          <label htmlFor="email">{t("gpart_labelEmail")}</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className={styles.champ}>
          <label htmlFor="companyName">{t("gpart_labelEntreprise")}</label>
          <input id="companyName" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
        </div>
        <div className={styles.champ}>
          <label htmlFor="nature">{t("gpart_labelNature")}</label>
          <select id="nature" value={nature} onChange={(e) => setNature(e.target.value as NaturePartenaire)}>
            <option value="ACHETEUR">{t("gpart_natureAcheteur")}</option>
            <option value="FOURNISSEUR">{t("gpart_natureFournisseur")}</option>
            <option value="LES_DEUX">{t("gpart_natureLesDeux")}</option>
            <option value="AUTRE">{t("gpart_natureAutre")}</option>
          </select>
        </div>
        <div className={styles.champ}>
          <label htmlFor="phone">{t("gliv_labelTelephone")}</label>
          <input
            id="phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+243 ..."
            // 11 déc. 2026, retour propriétaire : "insérer le numéro au
            // format code pays" — ce champ sert de repli pour le partage
            // WhatsApp des identifiants (voir contact = whatsapp || phone
            // plus bas), d'où la même normalisation que .whatsapp ci-dessous.
            onBlur={() => setPhone((v) => normaliserNumeroWhatsapp(v))}
          />
        </div>
        <div className={styles.champ}>
          <label htmlFor="whatsapp">{t("gpart_labelWhatsapp")}</label>
          <input
            id="whatsapp"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="+243 ..."
            onBlur={() => setWhatsapp((v) => normaliserNumeroWhatsapp(v))}
          />
        </div>
        <div className={styles.champ}>
          <label htmlFor="paymentTermsDays">{t("gpart_labelDelaiPaiement")}</label>
          <input
            id="paymentTermsDays"
            type="number"
            min={0}
            max={365}
            value={paymentTermsDays}
            onChange={(e) => setPaymentTermsDays(e.target.value)}
            placeholder="30"
          />
        </div>
        <div className={styles.champ} style={{ minWidth: "240px", flex: 1 }}>
          <label htmlFor="notes">{t("gpart_labelNotes")}</label>
          <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={1} />
        </div>
        <button className={styles.bouton} type="submit" disabled={ajoutEnCours || !fullName || !email}>
          {ajoutEnCours ? t("gpart_ajoutEnCours") : t("gpart_ajouterPartenaire")}
        </button>
      </form>
      <p style={{ color: "#555", fontSize: "0.875rem", marginBottom: "24px" }}>{t("gpart_noteResponsabilite")}</p>

      {chargement ? (
        <p>{t("gpart_chargement")}</p>
      ) : partenaires.length === 0 ? (
        <p>{t("gpart_aucunPartenaire")}</p>
      ) : (
        <div className={styles.tableauScroll}>
          <table className={styles.tableau}>
            <thead>
              <tr>
                <th>{t("eq_colNom")}</th>
                <th>{t("gpart_labelEntreprise")}</th>
                <th>{t("gpart_labelNature")}</th>
                <th>{t("eq_colContact")}</th>
                <th>{t("gpart_colDelaiPaiement")}</th>
                <th>{t("eq_colStatut")}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {partenaires.map((p) => (
                <tr key={p.id}>
                  <td>{p.user.fullName}</td>
                  <td>{p.companyName ?? "—"}</td>
                  <td>
                    <select value={p.nature} onChange={(e) => changerNature(p, e.target.value as NaturePartenaire)}>
                      <option value="ACHETEUR">{t("gpart_natureAcheteur")}</option>
                      <option value="FOURNISSEUR">{t("gpart_natureFournisseur")}</option>
                      <option value="LES_DEUX">{t("gpart_natureLesDeux")}</option>
                      <option value="AUTRE">{t("gpart_natureAutre")}</option>
                    </select>
                  </td>
                  <td>{p.whatsapp ?? p.phone ?? p.user.email ?? "—"}</td>
                  <td>{p.paymentTermsDays != null ? t("gpart_joursNet").replace("{n}", String(p.paymentTermsDays)) : "—"}</td>
                  <td>{p.active ? t("eq_statutActif") : t("eq_statutDesactive")}</td>
                  <td style={{ display: "flex", gap: "12px" }}>
                    <button className={styles.retirer} onClick={() => basculerActif(p)}>
                      {p.active ? t("gliv_desactiver") : t("gliv_reactiver")}
                    </button>
                    <button className={styles.retirer} onClick={() => reinitialiserMotDePasse(p)}>
                      {t("gpart_reinitialiserMotDePasse")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function PartenairesPage() {
  return (
    <ProtectedGestionPage>
      <PartenairesContent />
    </ProtectedGestionPage>
  );
}
