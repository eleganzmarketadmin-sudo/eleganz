"use client";

import { Fragment, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "../../lib/auth";
import { api, ApiError, getToken } from "../../lib/api";
import { formatDate, formatMoney } from "../../lib/money";
import { StatusTag } from "../../components/StatusTag";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { prixUnitaireEffectif } from "../../lib/price-tiers";
import styles from "./page.module.css";

interface OrderLine {
  id: string;
  quantity: number;
  unitPrice: string;
  // Demande de facture proforma (7 déc. 2026) — `sellPrice`/`priceTiers` ne
  // servent qu'à comparer, pour une ligne encore PROFORMA_REQUESTED, le prix
  // figé à la demande (`unitPrice` ci-dessus) au prix RÉELLEMENT en vigueur
  // maintenant (voir nouveauPrixLigne plus bas) — jamais utilisés une fois
  // la commande confirmée/créée directement.
  variant?: { sellPrice: string; priceTiers?: { minQuantity: number; unitPrice: string }[]; product: { id: string; name: string } };
  // "Déchargement" d'un article par la boutique (4 déc. 2026) — voir
  // OrdersService.dechargerLigne côté API.
  dechargeAt: string | null;
  dechargeMotif: string | null;
}

/**
 * Prix actuellement en vigueur pour cette ligne (prix de gros par palier
 * inclus) — comparé à `l.unitPrice` (figé à la demande de proforma) pour
 * avertir l'acheteur AVANT qu'il ne confirme (demande explicite du
 * propriétaire : "il doit voir le changement"). Le prix réellement appliqué
 * reste de toute façon recalculé côté serveur à la confirmation
 * (OrdersService.confirmProformaRequest) — cet aperçu est purement informatif.
 */
function nouveauPrixLigne(l: OrderLine): number | null {
  if (!l.variant) return null;
  return prixUnitaireEffectif(
    l.quantity,
    Number(l.variant.sellPrice),
    (l.variant.priceTiers ?? []).map((p) => ({ minQuantity: p.minQuantity, unitPrice: Number(p.unitPrice) })),
  );
}

interface EchelonnementTranche {
  id: string;
  numero: number;
  montant: string;
  dateEcheance: string;
  statut: "A_PAYER" | "PAYEE";
}

interface EchelonnementAchat {
  id: string;
  nombreTranches: number;
  tauxInteretPct: string;
  montantCash: string;
  montantTotal: string;
  product: { name: string };
  tranches: EchelonnementTranche[];
}

interface ShopOrder {
  id: string;
  shopId: string;
  status: string;
  subtotal: string;
  lines: OrderLine[];
  driver: { user: { fullName: string } } | null;
  // Preuve de livraison par code (18 oct. 2026) — généré côté API au
  // passage à IN_TRANSIT, remis à null une fois la livraison déclarée ;
  // présent ici seulement pendant la fenêtre où l'acheteur doit encore le
  // communiquer au livreur.
  deliveryCode: string | null;
  // Paiement échelonné (26 nov. 2026) — lecture seule ici : l'acheteur
  // consulte son échéancier mais ne peut pas marquer une tranche payée
  // (seule la boutique le peut, voir Gestion → Commandes).
  echelonnements: EchelonnementAchat[];
}

interface Order {
  id: string;
  totalAmount: string;
  currency: string;
  createdAt: string;
  shopOrders: ShopOrder[];
  // Mode de paiement annoncé à la commande (10 nov. 2026, point 2) — décide
  // quel circuit de suivi s'applique (paiement au moment de la commande vs
  // paiement à la livraison), voir annulationPossible() plus bas.
  payments?: { method: string }[];
}

const HUMEUR_PAR_STATUT: Record<string, "paye" | "attente" | "alerte" | "neutre"> = {
  PROFORMA_REQUESTED: "attente",
  CREATED: "attente",
  PAYMENT_PENDING: "attente",
  PAYMENT_CONFIRMED: "paye",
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
  PAYMENT_PENDING: "statut_paiementAttente",
  PAYMENT_CONFIRMED: "statut_paiementConfirme",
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

export default function CommandesPage() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const [commandes, setCommandes] = useState<Order[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [avisPour, setAvisPour] = useState<ShopOrder | null>(null);
  const [noteAvis, setNoteAvis] = useState(0);
  const [commentaireAvis, setCommentaireAvis] = useState("");
  const [avisEnvoyesPour, setAvisEnvoyesPour] = useState<Set<string>>(new Set());
  const [envoiAvisEnCours, setEnvoiAvisEnCours] = useState(false);
  // Signalement d'un problème côté acheteur (audit du 18 oct. 2026) —
  // POST /marketplace/orders/:id/dispute existait déjà côté API
  // (DisputesController.openAsBuyer) mais aucun écran Marketplace ne
  // l'appelait : l'acheteur ne pouvait ouvrir un litige qu'en écrivant à
  // l'admin hors plateforme.
  const [litigePour, setLitigePour] = useState<ShopOrder | null>(null);
  const [motifLitige, setMotifLitige] = useState("");
  const [envoiLitigeEnCours, setEnvoiLitigeEnCours] = useState(false);

  // Voir le commentaire détaillé dans AdminShell.tsx (13 nov. 2026) : on
  // revérifie le jeton stocké avant de rediriger, pour ne pas renvoyer à
  // tort vers la connexion un utilisateur fraîchement authentifié.
  useEffect(() => {
    if (!authLoading && !user && !getToken()) {
      router.replace("/marketplace/compte?retour=/marketplace/commandes");
    }
  }, [authLoading, user, router]);

  function recharger() {
    if (!user) return;
    api
      .get<Order[]>("/marketplace/orders/mine")
      .then(setCommandes)
      .catch((err) => setErreur(err instanceof ApiError ? err.message : t("cmd_erreurGenerique")))
      .finally(() => setChargement(false));
  }

  useEffect(recharger, [user]);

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

  /**
   * Confirmation d'une demande de facture proforma (7 déc. 2026, point 3 du
   * prompt) — transforme la demande en commande réelle à livrer ; les prix
   * sont recalculés par le serveur à CET instant (voir
   * OrdersService.confirmProformaRequest), jamais ceux affichés ici (qui ne
   * sont qu'un aperçu, voir nouveauPrixLigne plus haut).
   */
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

  // Annulation côté acheteur (demande du 16 oct. 2026, point 4) — n'est
  // proposée que tant que la boutique n'a pas commencé la préparation, les
  // mêmes statuts que le bouton d'annulation déjà existant côté Gestion
  // (voir ALLOWED_TRANSITIONS dans orders.service.ts).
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

  // Reflet des deux circuits de suivi côté API (orders.service.ts,
  // circuitSuivi()) : pour le paiement à la livraison, PAYMENT_CONFIRMED
  // n'arrive qu'après IN_TRANSIT (trop tard pour annuler), donc la liste
  // "annulable" ne doit pas y inclure ce statut dans ce cas — sinon le
  // bouton "annuler" apparaîtrait à tort juste avant la livraison.
  const STATUTS_ANNULABLES_PAIEMENT_COMMANDE = ["PROFORMA_REQUESTED", "CREATED", "PAYMENT_PENDING", "PAYMENT_CONFIRMED", "ACCEPTED"];
  const STATUTS_ANNULABLES_PAIEMENT_LIVRAISON = ["PROFORMA_REQUESTED", "CREATED", "ACCEPTED"];

  function annulationPossible(commande: Order, so: ShopOrder): boolean {
    const circuit =
      commande.payments?.[0]?.method === "CASH_ON_DELIVERY"
        ? STATUTS_ANNULABLES_PAIEMENT_LIVRAISON
        : STATUTS_ANNULABLES_PAIEMENT_COMMANDE;
    return circuit.includes(so.status);
  }

  // Statuts où signaler un problème n'a pas de sens : déjà annulée, déjà en
  // litige, déjà remboursée ou déjà en retour (un autre circuit prend le
  // relais). Le backend (DisputesService.open) n'impose lui-même aucune
  // restriction de statut — cette liste est une simple aide à la décision
  // côté écran, pas une règle de sécurité.
  const STATUTS_SANS_LITIGE_POSSIBLE = ["PROFORMA_REQUESTED", "CANCELLED", "DISPUTED", "REFUNDED", "RETURN_REQUESTED"];

  function ouvrirLitige(so: ShopOrder) {
    setLitigePour(so);
    setMotifLitige("");
    setErreur(null);
  }

  async function envoyerLitige() {
    if (!litigePour) return;
    if (!motifLitige.trim()) {
      setErreur(t("cmd_litigeMotifRequis"));
      return;
    }
    setEnvoiLitigeEnCours(true);
    setErreur(null);
    try {
      await api.post(`/marketplace/orders/${litigePour.id}/dispute`, { reason: motifLitige.trim() });
      setLitigePour(null);
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_litigeEchec"));
    } finally {
      setEnvoiLitigeEnCours(false);
    }
  }

  function ouvrirAvis(so: ShopOrder) {
    setAvisPour(so);
    setNoteAvis(0);
    setCommentaireAvis("");
    setErreur(null);
  }

  async function envoyerAvis() {
    if (!avisPour || !noteAvis) {
      setErreur(t("avis_choisirNoteErreur"));
      return;
    }
    setEnvoiAvisEnCours(true);
    setErreur(null);
    try {
      await api.post(`/marketplace/shops/${avisPour.shopId}/reviews`, {
        shopOrderId: avisPour.id,
        productId: avisPour.lines[0]?.variant?.product.id,
        rating: noteAvis,
        comment: commentaireAvis.trim() || undefined,
      });
      setAvisEnvoyesPour((prev) => new Set(prev).add(avisPour.id));
      setAvisPour(null);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_avisEchec"));
    } finally {
      setEnvoiAvisEnCours(false);
    }
  }

  if (authLoading || !user) return null;

  return (
    <div className={styles.cadre}>
      <h1 className={styles.titre}>{t("nav_mesCommandes")}</h1>

      {chargement ? (
        <p>{t("commun_chargement")}</p>
      ) : erreur ? (
        <p>{erreur}</p>
      ) : commandes.length === 0 ? (
        <p className={styles.messageVide}>
          {t("cmd_aucuneCommande")} <Link href="/marketplace">{t("accueil_parcourirVitrine")}</Link>.
        </p>
      ) : (
        commandes.map((commande) => (
          <div className={styles.commande} key={commande.id}>
            <div className={styles.entete}>
              <span>{formatDate(commande.createdAt)}</span>
              <span className="chiffre">{formatMoney(Number(commande.totalAmount), commande.currency)}</span>
            </div>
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
                    <span
                      style={{
                        display: "block",
                        fontSize: "0.8125rem",
                        fontWeight: 600,
                        color: "var(--color-vert-paiement)",
                      }}
                    >
                      {t("cmd_codeLivraison").replace("{{code}}", so.deliveryCode)}
                    </span>
                  )}
                  {/* "Déchargement" d'un article par la boutique (4 déc.
                      2026) — l'acheteur doit voir CE qui a été retiré et
                      pourquoi, voir OrdersService.dechargerLigne. */}
                  {so.lines
                    .filter((l) => l.dechargeAt)
                    .map((l) => (
                      <span
                        key={l.id}
                        style={{
                          display: "block",
                          fontSize: "0.8125rem",
                          fontWeight: 600,
                          color: "var(--color-flamme)",
                        }}
                      >
                        ⚠{" "}
                        {t("cmd_articleRetire")
                          .replace("{{article}}", l.variant?.product.name ?? "")
                          .replace("{{motif}}", l.dechargeMotif ?? "")}
                      </span>
                    ))}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <StatusTag
                    label={CLES_STATUT[so.status] ? t(CLES_STATUT[so.status]) : so.status}
                    humeur={HUMEUR_PAR_STATUT[so.status] ?? "neutre"}
                  />
                  {so.status === "PROFORMA_REQUESTED" && (
                    <button
                      disabled={enCours === so.id}
                      onClick={() => confirmerProforma(so.id)}
                      style={{
                        border: "2px solid var(--color-vert-paiement)",
                        color: "var(--color-vert-paiement)",
                        background: "none",
                        padding: "6px 10px",
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      {t("cmd_confirmerCommande")}
                    </button>
                  )}
                  {so.status === "DELIVERED_DECLARED" && (
                    <button
                      disabled={enCours === so.id}
                      onClick={() => confirmerReception(so.id)}
                      style={{
                        border: "2px solid var(--color-vert-paiement)",
                        color: "var(--color-vert-paiement)",
                        background: "none",
                        padding: "6px 10px",
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      {t("cmd_confirmerReception")}
                    </button>
                  )}
                  {annulationPossible(commande, so) && (
                    <button
                      disabled={enCours === so.id}
                      onClick={() => annulerCommande(so.id)}
                      style={{
                        border: "2px solid var(--color-flamme)",
                        color: "var(--color-flamme)",
                        background: "none",
                        padding: "6px 10px",
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      {t("cmd_annulerCommande")}
                    </button>
                  )}
                  {["RECEIVED_CONFIRMED", "CLOSED"].includes(so.status) &&
                    (avisEnvoyesPour.has(so.id) ? (
                      <span style={{ color: "var(--color-vert-paiement)", fontSize: "0.8125rem" }}>{t("cmd_avisEnvoye")}</span>
                    ) : (
                      <button
                        onClick={() => ouvrirAvis(so)}
                        style={{
                          border: "2px solid var(--color-magenta)",
                          color: "var(--color-magenta)",
                          background: "none",
                          padding: "6px 10px",
                          cursor: "pointer",
                          fontWeight: 600,
                        }}
                      >
                        {t("avis_laisserAvis")}
                      </button>
                    ))}
                  {!STATUTS_SANS_LITIGE_POSSIBLE.includes(so.status) && (
                    <button
                      onClick={() => ouvrirLitige(so)}
                      style={{
                        border: "2px solid var(--color-texte-muted)",
                        color: "var(--color-texte-muted)",
                        background: "none",
                        padding: "6px 10px",
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      {t("cmd_signalerProbleme")}
                    </button>
                  )}
                </span>
              </div>
              {so.status === "PROFORMA_REQUESTED" && (() => {
                // Demande de facture proforma (7 déc. 2026) — l'acheteur doit
                // voir tout changement de prix AVANT de confirmer (demande
                // explicite du propriétaire) ; ce qui est affiché ici n'est
                // qu'un aperçu, le prix réellement appliqué est toujours
                // recalculé côté serveur à la confirmation (voir
                // OrdersService.confirmProformaRequest).
                const lignesChangees = so.lines.filter((l) => {
                  const nouveau = nouveauPrixLigne(l);
                  return nouveau !== null && Math.abs(nouveau - Number(l.unitPrice)) > 0.001;
                });
                return (
                  <div style={{ padding: "0 0 var(--espace-2)", fontSize: "0.8125rem" }}>
                    <p style={{ margin: "0 0 4px", color: "var(--color-texte-muted)" }}>
                      {t("cmd_noteProformaEnAttente")}
                    </p>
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
              {so.echelonnements.length > 0 && (
                <div style={{ padding: "0 0 var(--espace-2)" }}>
                  {so.echelonnements.map((ech) => (
                    <div key={ech.id} style={{ marginBottom: "8px" }}>
                      <div style={{ fontWeight: 600, fontSize: "0.8125rem", marginBottom: "4px" }}>
                        {t("cmd_echeancierTitre").replace("{{article}}", ech.product.name)}
                      </div>
                      <table style={{ width: "100%", fontSize: "0.8125rem", borderCollapse: "collapse" }}>
                        <tbody>
                          {ech.tranches.map((tr) => {
                            const enRetard = tr.statut === "A_PAYER" && new Date(tr.dateEcheance) < new Date();
                            return (
                              <tr key={tr.id}>
                                <td style={{ padding: "2px 8px 2px 0" }}>
                                  {t("cmd_echeancierTranche").replace("{{numero}}", String(tr.numero))}
                                </td>
                                <td style={{ padding: "2px 8px" }}>{formatDate(tr.dateEcheance)}</td>
                                <td className="chiffre" style={{ padding: "2px 8px" }}>
                                  {formatMoney(Number(tr.montant), commande.currency)}
                                </td>
                                <td style={{ padding: "2px 0" }}>
                                  {tr.statut === "PAYEE" ? (
                                    <StatusTag label={t("cmd_echeancierPayee")} humeur="paye" />
                                  ) : enRetard ? (
                                    <StatusTag label={t("cmd_echeancierEnRetard")} humeur="alerte" />
                                  ) : (
                                    <StatusTag label={t("cmd_echeancierAPayer")} humeur="attente" />
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}
              </Fragment>
            ))}
          </div>
        ))
      )}

      {avisPour && (
        <div className={styles.modaleFond} onClick={() => setAvisPour(null)}>
          <div className={styles.modale} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: "12px" }}>{t("cmd_votreAvis")}</h2>
            <div style={{ marginBottom: "12px" }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  onClick={() => setNoteAvis(n)}
                  style={{
                    background: "none",
                    border: "none",
                    fontSize: "1.5rem",
                    cursor: "pointer",
                    color: n <= noteAvis ? "var(--color-or)" : "var(--color-border)",
                    padding: "0 2px",
                  }}
                  aria-label={`${n} ${t("avis_etoileLabel")}`}
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              placeholder={t("cmd_placeholderExperience")}
              value={commentaireAvis}
              onChange={(e) => setCommentaireAvis(e.target.value)}
              rows={3}
              style={{ width: "100%", boxSizing: "border-box", padding: "10px", border: "1px solid var(--color-border)", marginBottom: "12px" }}
            />
            {erreur && <div className={styles.erreur}>{erreur}</div>}
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={envoyerAvis}
                disabled={envoiAvisEnCours}
                style={{
                  background: "var(--color-magenta)",
                  color: "#fff",
                  border: "none",
                  padding: "10px 16px",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                {envoiAvisEnCours ? t("avis_envoiEnCours") : t("avis_publier")}
              </button>
              <button
                onClick={() => setAvisPour(null)}
                style={{ background: "none", border: "none", color: "var(--color-texte-muted)", cursor: "pointer" }}
              >
                {t("action_annuler")}
              </button>
            </div>
          </div>
        </div>
      )}

      {litigePour && (
        <div className={styles.modaleFond} onClick={() => setLitigePour(null)}>
          <div className={styles.modale} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: "12px" }}>{t("cmd_litigeTitre")}</h2>
            <textarea
              placeholder={t("cmd_litigePlaceholder")}
              value={motifLitige}
              onChange={(e) => setMotifLitige(e.target.value)}
              rows={4}
              style={{ width: "100%", boxSizing: "border-box", padding: "10px", border: "1px solid var(--color-border)", marginBottom: "12px" }}
            />
            {erreur && <div className={styles.erreur}>{erreur}</div>}
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={envoyerLitige}
                disabled={envoiLitigeEnCours}
                style={{
                  background: "var(--color-flamme)",
                  color: "#fff",
                  border: "none",
                  padding: "10px 16px",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                {envoiLitigeEnCours ? t("cmd_envoiLitigeEnCours") : t("cmd_envoyerLitige")}
              </button>
              <button
                onClick={() => setLitigePour(null)}
                style={{ background: "none", border: "none", color: "var(--color-texte-muted)", cursor: "pointer" }}
              >
                {t("action_annuler")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
