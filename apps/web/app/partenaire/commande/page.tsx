"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PartenaireShell } from "../PartenaireShell";
import { useCart } from "../../lib/cart-context";
import { api, ApiError } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { normaliserNumeroWhatsapp } from "../../lib/telephone";
import styles from "./page.module.css";

/**
 * Validation de commande côté partenaire (7 déc. 2026, 4ᵉ volet) — contient
 * les DEUX actions demandées explicitement ("demander les factures
 * proforma, confirmer les commandes et passer leurs commandes") : une
 * commande ferme directe, ou une demande de proforma d'abord (confirmée
 * ensuite depuis /partenaire/commandes). Contrairement à
 * marketplace/commande/page.tsx (grand public, où la demande de proforma a
 * été retirée le 7 déc. 2026 — décision du propriétaire), ce bouton reste
 * ici le cœur même de la demande.
 *
 * Pas de sélecteur de mode de paiement ni de paiement échelonné : un achat
 * partenaire bascule AUTOMATIQUEMENT sur PARTNER_CREDIT côté serveur dès
 * que le compte est un ShopPartner actif de la boutique concernée (voir
 * OrdersService.createOrder/createProformaRequest) — tout mode de paiement
 * envoyé ici serait de toute façon ignoré pour ce cas précis.
 */
function CommandePartenaireContent() {
  const { t } = useLocale();
  const { lignes, total, devise, vider } = useCart();
  const [enCours, setEnCours] = useState(false);
  const [enCoursProforma, setEnCoursProforma] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [resultat, setResultat] = useState<"commande" | "proforma" | null>(null);

  const [whatsapp, setWhatsapp] = useState("");
  const [telephone, setTelephone] = useState("");
  const [commune, setCommune] = useState("");
  const [quartier, setQuartier] = useState("");
  const [avenue, setAvenue] = useState("");
  const [repere, setRepere] = useState("");
  const [note, setNote] = useState("");
  // Commentaire à la demande de proforma (7 déc. 2026, 4ᵉ volet — "ajouter
  // une option commentaire à la demande de proforma") — distinct de `note`
  // ci-dessus (note de livraison générale, déjà utilisée par toute
  // commande) : visible par la boutique sur Gestion > Commandes à côté de
  // CETTE demande précise. Envoyé avec les deux actions (commande directe
  // ou demande de proforma) par simplicité d'un seul corps de requête
  // partagé — OrdersService.createOrder l'ignore silencieusement, seule
  // createProformaRequest l'enregistre (voir Order.proformaComment).
  const [commentaireProforma, setCommentaireProforma] = useState("");

  useEffect(() => {
    api
      .get<{ phone: string | null }>("/auth/me")
      .then((compte) => {
        if (compte.phone) {
          setTelephone((valeur) => valeur || compte.phone!);
          setWhatsapp((valeur) => valeur || compte.phone!);
        }
      })
      .catch(() => {
        // Non bloquant : sans numéro enregistré, la saisie libre reste disponible.
      });
  }, []);

  function construireCorpsCommande() {
    return {
      items: lignes.map((l) => ({ variantId: l.variantId, quantity: l.quantity, paiementEchelonne: false })),
      buyerWhatsapp: whatsapp.trim() || undefined,
      buyerPhone: telephone.trim() || undefined,
      deliveryCommune: commune.trim() || undefined,
      deliveryQuartier: quartier.trim() || undefined,
      deliveryAvenue: avenue.trim() || undefined,
      deliveryRepere: repere.trim() || undefined,
      deliveryNote: note.trim() || undefined,
      proformaComment: commentaireProforma.trim() || undefined,
      paymentMethod: "CASH" as const,
    };
  }

  async function confirmer() {
    setEnCours(true);
    setErreur(null);
    try {
      await api.post("/marketplace/orders", construireCorpsCommande());
      vider();
      setResultat("commande");
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_erreurEnregistrement"));
    } finally {
      setEnCours(false);
    }
  }

  async function demanderProforma() {
    setEnCoursProforma(true);
    setErreur(null);
    try {
      await api.post("/marketplace/orders/proforma", construireCorpsCommande());
      vider();
      setResultat("proforma");
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_demandeProformaImpossible"));
    } finally {
      setEnCoursProforma(false);
    }
  }

  if (resultat === "commande") {
    return (
      <div className={styles.cadre}>
        <div className={styles.confirmation}>
          <h1>{t("cmd_titreConfirmee")}</h1>
          <p>{t("cmd_texteConfirmee")}</p>
          <p style={{ marginTop: "24px" }}>
            <Link href="/partenaire/commandes">{t("cmd_suivreMesCommandes")}</Link>
          </p>
        </div>
      </div>
    );
  }

  if (resultat === "proforma") {
    return (
      <div className={styles.cadre}>
        <div className={styles.confirmation}>
          <h1>{t("cmd_titreProformaDemandee")}</h1>
          <p>{t("cmd_texteProformaDemandee")}</p>
          <p style={{ marginTop: "24px" }}>
            <Link href="/partenaire/commandes">{t("cmd_suivreMesCommandes")}</Link>
          </p>
        </div>
      </div>
    );
  }

  if (lignes.length === 0) {
    return (
      <div className={styles.cadre}>
        <p>
          {t("panier_vide")} <Link href="/partenaire/catalogue">{t("pshell_nav_catalogue")}</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.cadre}>
      <h1 className={styles.titre}>{t("cmd_titreConfirmer")}</h1>

      <div className={styles.recap}>
        {lignes.map((l) => (
          <div className={styles.ligne} key={l.variantId}>
            <span>
              {l.productName} × {l.quantity}
            </span>
            <span className="chiffre">{formatMoney(l.quantity * l.unitPrice, l.currency)}</span>
          </div>
        ))}
        <div className={styles.total}>
          <span>{t("panier_total")}</span>
          <span className="chiffre">{formatMoney(total, devise)}</span>
        </div>
      </div>

      <p className={styles.note}>{t("pcmd_noteConditions")}</p>

      <div className={styles.livraison}>
        <h2 className={styles.sousTitre}>{t("cmd_sousTitreLivraison")}</h2>
        <p className={styles.note} style={{ marginBottom: "var(--espace-3)" }}>
          {t("cmd_noteLivraison")}
        </p>
        <div className={styles.champs}>
          <label className={styles.champ}>
            <span>{t("cmd_labelWhatsapp")}</span>
            <input
              type="tel"
              placeholder={t("cmd_placeholderWhatsapp")}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              // Voir le commentaire détaillé dans marketplace/commande/page.tsx
              // (même correctif, même jour) : normalise au format +243... dès
              // la sortie du champ.
              onBlur={() => setWhatsapp((v) => normaliserNumeroWhatsapp(v))}
            />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelTelephone")}</span>
            <input type="tel" placeholder={t("cmd_placeholderTelephone")} value={telephone} onChange={(e) => setTelephone(e.target.value)} />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelCommune")}</span>
            <input value={commune} onChange={(e) => setCommune(e.target.value)} placeholder={t("cmd_placeholderCommune")} />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelQuartier")}</span>
            <input value={quartier} onChange={(e) => setQuartier(e.target.value)} placeholder={t("cmd_placeholderQuartier")} />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelAvenue")}</span>
            <input value={avenue} onChange={(e) => setAvenue(e.target.value)} placeholder={t("cmd_placeholderAvenue")} />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelRepere")}</span>
            <input value={repere} onChange={(e) => setRepere(e.target.value)} placeholder={t("cmd_placeholderRepere")} />
          </label>
        </div>
        <label className={styles.champ} style={{ marginTop: "var(--espace-3)" }}>
          <span>{t("cmd_labelNote")}</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={t("cmd_placeholderNote")} />
        </label>
      </div>

      <label className={styles.champ} style={{ marginTop: "var(--espace-3)" }}>
        <span>{t("pcmd_labelCommentaireProforma")}</span>
        <textarea
          value={commentaireProforma}
          onChange={(e) => setCommentaireProforma(e.target.value)}
          rows={2}
          placeholder={t("pcmd_placeholderCommentaireProforma")}
        />
      </label>
      <p className={styles.note} style={{ marginTop: "4px" }}>
        {t("pcmd_noteCommentaireProforma")}
      </p>

      {erreur && <div className={styles.erreur}>{erreur}</div>}

      <button className={styles.bouton} onClick={confirmer} disabled={enCours || enCoursProforma}>
        {enCours ? t("cmd_enregistrementEnCours") : t("cmd_confirmerCommande")}
      </button>

      <button
        className={styles.bouton}
        style={{ marginTop: "var(--espace-2)", background: "none", border: "2px solid var(--color-bourgogne-texte)", color: "var(--color-bourgogne-texte)" }}
        onClick={demanderProforma}
        disabled={enCours || enCoursProforma}
      >
        {enCoursProforma ? t("cmd_enregistrementEnCours") : t("cmd_demanderProforma")}
      </button>
      <p className={styles.note} style={{ marginTop: "var(--espace-2)" }}>
        {t("cmd_noteDemandeProforma")}
      </p>
    </div>
  );
}

export default function CommandePartenairePage() {
  return (
    <PartenaireShell>
      <CommandePartenaireContent />
    </PartenaireShell>
  );
}
