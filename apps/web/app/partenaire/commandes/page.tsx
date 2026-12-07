"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { PartenaireShell } from "../PartenaireShell";
import { api, ApiError } from "../../lib/api";
import { formatDate, formatMoney } from "../../lib/money";
import { StatusTag } from "../../components/StatusTag";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { prixUnitaireEffectif } from "../../lib/price-tiers";
import { construireUrlPdfPublique, ouvrirDocumentPdf } from "../../lib/pdf";
import styles from "./page.module.css";

interface OrderLine {
  id: string;
  quantity: number;
  unitPrice: string;
  variant?: { sellPrice: string; priceTiers?: { minQuantity: number; unitPrice: string }[]; product: { id: string; name: string } };
}

interface ShopOrder {
  id: string;
  status: string;
  lines: OrderLine[];
  driver: { user: { fullName: string } } | null;
  deliveryCode: string | null;
  // Document PROFORMA déjà émis OFFICIELLEMENT par la boutique (7 déc. 2026,
  // 4ᵉ volet) — voir OrdersService.listForBuyer : dès qu'il existe, on
  // propose le PDF officiel (public, signé par la boutique) plutôt que le
  // PDF provisoire "non validé" (telechargerProforma ci-dessous).
  documents?: { id: string; createdAt: string }[];
}

interface Order {
  id: string;
  totalAmount: string;
  currency: string;
  createdAt: string;
  shopOrders: ShopOrder[];
  payments?: { method: string; dueDate: string | null }[];
}

function nouveauPrixLigne(l: OrderLine): number | null {
  if (!l.variant) return null;
  return prixUnitaireEffectif(
    l.quantity,
    Number(l.variant.sellPrice),
    (l.variant.priceTiers ?? []).map((p) => ({ minQuantity: p.minQuantity, unitPrice: Number(p.unitPrice) })),
  );
}

const HUMEUR_PAR_STATUT: Record<string, "paye" | "attente" | "alerte" | "neutre"> = {
  PROFORMA_REQUESTED: "attente",
  CREATED: "attente",
  ACCEPTED: "neutre",
  PREPARING: "neutre",
  READY_FOR_PICKUP: "neutre",
  PICKED_UP: "neutre",
  IN_TRANSIT: "neutre",
  DELIVERED_DECLARED: "neutre",
  RECEIVED_CONFIRMED: "paye",
  CLOSED: "paye",
  CANCELLED: "alerte",
  DISPUTED: "alerte",
  RETURN_REQUESTED: "alerte",
  REFUNDED: "alerte",
};

const CLES_STATUT: Record<string, string> = {
  PROFORMA_REQUESTED: "statut_proformaDemandee",
  CREATED: "statut_creee",
  ACCEPTED: "statut_accepteeBoutique",
  PREPARING: "statut_enPreparation",
  READY_FOR_PICKUP: "statut_preteEnlevement",
  PICKED_UP: "statut_recupereeLivreur",
  IN_TRANSIT: "statut_enLivraison",
  DELIVERED_DECLARED: "statut_livraisonDeclaree",
  RECEIVED_CONFIRMED: "statut_receptionConfirmee",
  CLOSED: "statut_terminee",
  CANCELLED: "statut_annulee",
  DISPUTED: "statut_enLitige",
  RETURN_REQUESTED: "statut_retourDemande",
  REFUNDED: "statut_remboursee",
};

// Circuit distinct des partenaires (7 déc. 2026) — voir
// ALLOWED_TRANSITIONS_PARTENAIRE dans orders.service.ts : seuls
// PROFORMA_REQUESTED/CREATED/ACCEPTED permettent encore d'annuler (pas de
// PAYMENT_PENDING/PAYMENT_CONFIRMED dans ce circuit).
const STATUTS_ANNULABLES = ["PROFORMA_REQUESTED", "CREATED", "ACCEPTED"];

/**
 * "Mes commandes" côté partenaire (7 déc. 2026, 4ᵉ volet — "confirmer les
 * commandes") — version allégée de marketplace/commandes/page.tsx : mêmes
 * trois actions (confirmer une proforma, confirmer la réception, annuler),
 * mais sans avis ni litige (hors du périmètre explicitement demandé pour ce
 * portail) ni échéancier de paiement échelonné (fonctionnalité acheteur
 * grand public, sans rapport avec le crédit partenaire — voir `dueDate`
 * ci-dessous à la place, propre à PARTNER_CREDIT).
 */
function CommandesPartenaireContent() {
  const { t } = useLocale();
  const [commandes, setCommandes] = useState<Order[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  function recharger() {
    api
      .get<Order[]>("/marketplace/orders/mine")
      .then(setCommandes)
      .catch((err) => setErreur(err instanceof ApiError ? err.message : t("cmd_erreurGenerique")))
      .finally(() => setChargement(false));
  }

  useEffect(recharger, []);

  async function confirmerReception(shopOrderId: string) {
    setEnCours(shopOrderId);
    try {
      await api.post(`/marketplace/orders/${shopOrderId}/confirm-receipt`);
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_confirmationImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  async function confirmerProforma(shopOrderId: string) {
    setEnCours(shopOrderId);
    try {
      await api.post(`/marketplace/orders/${shopOrderId}/confirm-proforma`);
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_confirmationProformaImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  async function annulerCommande(shopOrderId: string) {
    if (!window.confirm(t("cmd_confirmerAnnulation"))) return;
    setEnCours(shopOrderId);
    try {
      await api.post(`/marketplace/orders/${shopOrderId}/cancel`);
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_annulationImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  /**
   * Télécharger/ouvrir le PDF de la proforma (7 déc. 2026, 4ᵉ volet) —
   * "donner l'option de télécharger la proforma avec mention non validé par
   * le vendeur en attendant l'envoie par le vendeur de la proforma signée".
   * Dès que la boutique a émis le document OFFICIEL (so.documents non vide,
   * via envoyerProformaWhatsapp ou le nouveau bouton équivalent côté
   * Gestion), on ouvre CE lien public (signé, stable) plutôt que de
   * régénérer le PDF provisoire — qui reste toujours marqué "NON VALIDÉ PAR
   * LE VENDEUR" et n'est donc plus pertinent une fois l'officiel disponible.
   */
  async function telechargerProforma(so: ShopOrder) {
    if (so.documents && so.documents.length > 0) {
      window.open(construireUrlPdfPublique(so.documents[0].id), "_blank", "noopener,noreferrer");
      return;
    }
    setEnCours(so.id);
    setErreur(null);
    try {
      await ouvrirDocumentPdf(`/marketplace/orders/${so.id}/proforma-provisoire/pdf`);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : t("gcmd_generationDocumentImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  // Barre de filtre (7 déc. 2026, 7ᵉ volet) — "ajouter une barre de tri ou
  // bouton pour filtrer les commandes annulées, confirmées, demande de
  // proforma". Filtre appliqué au niveau de chaque SOUS-commande (ShopOrder)
  // plutôt qu'à la commande entière : une commande peut désormais couvrir
  // plusieurs boutiques (6ᵉ volet, multi-boutiques), chacune avec son propre
  // statut — une commande dont une seule sous-commande correspond reste
  // affichée, mais seules ses sous-commandes correspondantes sont rendues.
  const [filtre, setFiltre] = useState<"TOUTES" | "PROFORMA" | "CONFIRMEES" | "ANNULEES">("TOUTES");
  const STATUTS_ANNULES = ["CANCELLED", "DISPUTED", "RETURN_REQUESTED", "REFUNDED"];

  function correspondAuFiltre(so: ShopOrder): boolean {
    if (filtre === "TOUTES") return true;
    if (filtre === "PROFORMA") return so.status === "PROFORMA_REQUESTED";
    if (filtre === "ANNULEES") return STATUTS_ANNULES.includes(so.status);
    return so.status !== "PROFORMA_REQUESTED" && !STATUTS_ANNULES.includes(so.status);
  }

  const commandesAffichees = commandes
    .map((commande) => ({ ...commande, shopOrders: commande.shopOrders.filter(correspondAuFiltre) }))
    .filter((commande) => commande.shopOrders.length > 0);

  return (
    <div className={styles.cadre}>
      <h1 className={styles.titre}>{t("pshell_nav_commandes")}</h1>
      {commandes.length > 0 && (
        <div className={styles.filtres}>
          {(["TOUTES", "PROFORMA", "CONFIRMEES", "ANNULEES"] as const).map((f) => (
            <button
              key={f}
              className={`${styles.filtreBouton} ${filtre === f ? styles.filtreBoutonActif : ""}`}
              onClick={() => setFiltre(f)}
            >
              {t(
                f === "TOUTES"
                  ? "pcmd_filtreToutes"
                  : f === "PROFORMA"
                    ? "pcmd_filtreProforma"
                    : f === "CONFIRMEES"
                      ? "pcmd_filtreConfirmees"
                      : "pcmd_filtreAnnulees",
              )}
            </button>
          ))}
        </div>
      )}
      {erreur && <div className={styles.erreur}>{erreur}</div>}

      {chargement ? (
        <p>{t("commun_chargement")}</p>
      ) : commandes.length === 0 ? (
        <p className={styles.messageVide}>
          {t("cmd_aucuneCommande")} <Link href="/partenaire/catalogue">{t("pshell_nav_catalogue")}</Link>.
        </p>
      ) : commandesAffichees.length === 0 ? (
        <p className={styles.messageVide}>{t("commun_aucuneCommandeFiltre")}</p>
      ) : (
        commandesAffichees.map((commande) => {
          const echeance = commande.payments?.[0]?.dueDate;
          return (
            <div className={styles.commande} key={commande.id}>
              <div className={styles.entete}>
                <span>{formatDate(commande.createdAt)}</span>
                <span className="chiffre">{formatMoney(Number(commande.totalAmount), commande.currency)}</span>
              </div>
              {echeance && (
                <div style={{ padding: "0 var(--espace-4)", fontSize: "0.8125rem", color: "var(--color-texte-muted)" }}>
                  {t("pcmd_echeanceReglement").replace("{{date}}", formatDate(echeance))}
                </div>
              )}
              {commande.shopOrders.map((so) => (
                <Fragment key={so.id}>
                  <div className={styles.sousCommande}>
                    <span>
                      {so.lines.length} {t("cmd_articleSuffix")}
                      {so.driver && (
                        <span style={{ display: "block", fontSize: "0.8125rem", color: "var(--color-texte-muted)" }}>
                          {t("cmd_confieA").replace("{{nom}}", so.driver.user.fullName)}
                        </span>
                      )}
                      {so.deliveryCode && (
                        <span style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-vert-paiement)" }}>
                          {t("cmd_codeLivraison").replace("{{code}}", so.deliveryCode)}
                        </span>
                      )}
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <StatusTag label={CLES_STATUT[so.status] ? t(CLES_STATUT[so.status]) : so.status} humeur={HUMEUR_PAR_STATUT[so.status] ?? "neutre"} />
                      {so.status === "PROFORMA_REQUESTED" && (
                        <button
                          className={styles.boutonSecondaire}
                          disabled={enCours === so.id}
                          onClick={() => telechargerProforma(so)}
                        >
                          {so.documents && so.documents.length > 0
                            ? t("pcmd_telechargerProforma")
                            : t("pcmd_telechargerProformaProvisoire")}
                        </button>
                      )}
                      {so.status === "PROFORMA_REQUESTED" && (
                        <button className={styles.bouton} disabled={enCours === so.id} onClick={() => confirmerProforma(so.id)}>
                          {t("cmd_confirmerCommande")}
                        </button>
                      )}
                      {so.status === "DELIVERED_DECLARED" && (
                        <button className={styles.bouton} disabled={enCours === so.id} onClick={() => confirmerReception(so.id)}>
                          {t("cmd_confirmerReception")}
                        </button>
                      )}
                      {STATUTS_ANNULABLES.includes(so.status) && (
                        <button className={styles.boutonAlerte} disabled={enCours === so.id} onClick={() => annulerCommande(so.id)}>
                          {t("cmd_annulerCommande")}
                        </button>
                      )}
                    </span>
                  </div>
                  {so.status === "PROFORMA_REQUESTED" &&
                    (() => {
                      const lignesChangees = so.lines.filter((l) => {
                        const nouveau = nouveauPrixLigne(l);
                        return nouveau !== null && Math.abs(nouveau - Number(l.unitPrice)) > 0.001;
                      });
                      return (
                        <div style={{ padding: "0 var(--espace-4) var(--espace-2)", fontSize: "0.8125rem" }}>
                          <p style={{ margin: "0 0 4px", color: "var(--color-texte-muted)" }}>{t("cmd_noteProformaEnAttente")}</p>
                          {lignesChangees.length > 0 && (
                            <div style={{ color: "var(--color-flamme)", fontWeight: 600 }}>
                              <p style={{ margin: "0 0 4px" }}>{t("cmd_prixModifieBanniere")}</p>
                              {lignesChangees.map((l) => (
                                <div key={l.id}>
                                  {l.variant?.product.name} —{" "}
                                  {t("cmd_ligneNouveauPrix")
                                    .replace("{{nouveau}}", formatMoney(nouveauPrixLigne(l)!, commande.currency))
                                    .replace("{{ancien}}", formatMoney(Number(l.unitPrice), commande.currency))}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </Fragment>
              ))}
            </div>
          );
        })
      )}
    </div>
  );
}

export default function CommandesPartenairePage() {
  return (
    <PartenaireShell>
      <CommandesPartenaireContent />
    </PartenaireShell>
  );
}
