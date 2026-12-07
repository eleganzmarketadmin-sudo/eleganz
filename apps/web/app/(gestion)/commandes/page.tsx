"use client";

import { useEffect, useState } from "react";
import { ProtectedGestionPage } from "../../components/ProtectedGestionPage";
import { StatusTag } from "../../components/StatusTag";
import { useShop } from "../../lib/shop-context";
import { api, ApiError } from "../../lib/api";
import { formatMoney, formatDate } from "../../lib/money";
import {
  ouvrirDocumentPdf,
  construireUrlPdfPublique,
  construireLienWhatsapp,
  ouvrirPartageWhatsapp,
} from "../../lib/pdf";
import { telechargerFichier } from "../../lib/telecharger-fichier";
import { useLocale } from "../../lib/i18n/LocaleContext";
import styles from "./page.module.css";

interface OrderLine {
  id: string;
  variantId: string;
  quantity: number;
  unitPrice: string;
  variant: { size: string | null; color: string | null; product: { name: string } };
  // "Déchargement" d'un article (4 déc. 2026) — voir OrdersService.dechargerLigne.
  dechargeAt: string | null;
  dechargeMotif: string | null;
}

// Livreur propre à la boutique (13 oct. 2026, 1ʳᵉ demande du jour) — en
// remplacement du réseau de livreurs plateforme (fermé au grand public) :
// une fiche gérée par la boutique elle-même, sous sa propre responsabilité,
// voir (gestion)/livreurs/page.tsx.
interface Livreur {
  id: string;
  fullName: string;
  phone: string | null;
  vehicleType: string | null;
  active: boolean;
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

interface Paiement {
  method: string;
  confirmed: boolean;
  dueDate?: string | null;
}

interface ShopOrder {
  id: string;
  status: string;
  subtotal: string;
  createdAt: string;
  lines: OrderLine[];
  shopDriver: { id: string; fullName: string; phone: string | null } | null;
  // Paiement échelonné (26 nov. 2026) — voir le commentaire sur
  // OrdersService.listForShop/marquerTranchePayee.
  echelonnements: EchelonnementAchat[];
  // Paiement de CETTE sous-commande (7 déc. 2026, multi-boutiques) —
  // relation directe, jamais `order.payments` (voir OrdersService.
  // listForShop : `order.payments` mélangerait le paiement d'une AUTRE
  // boutique si la commande en couvre plusieurs). Utiliser paiementDe(so)
  // ci-dessous plutôt que ce champ directement, pour le repli sur les
  // commandes antérieures à ce champ.
  payments?: Paiement[];
  order: {
    id: string;
    createdAt: string;
    buyer?: { fullName: string; phone: string | null };
    buyerWhatsapp?: string | null;
    buyerPhone?: string | null;
    deliveryCommune?: string | null;
    deliveryQuartier?: string | null;
    deliveryAvenue?: string | null;
    deliveryRepere?: string | null;
    deliveryNote?: string | null;
    // Commentaire à la demande de proforma (7 déc. 2026, 4ᵉ volet) — voir
    // Order.proformaComment.
    proformaComment?: string | null;
    // Repli pour une commande antérieure au champ ShopOrder.payments
    // ci-dessus — voir OrdersService.listForShop.
    payments?: Paiement[];
  };
}

/** Le paiement de CETTE sous-commande précise — voir le commentaire sur
 * ShopOrder.payments ci-dessus : jamais `so.order.payments[0]` directement,
 * qui ne reste rempli que pour une commande antérieure au 7 déc. 2026. */
function paiementDe(so: ShopOrder): Paiement | undefined {
  return so.payments?.[0] ?? so.order.payments?.[0];
}

// Statuts où la commande n'est pas encore partie en livraison (4 déc. 2026)
// — reflet côté écran de OrdersService.STATUTS_DECHARGE_AUTORISEE, seule
// fenêtre où "décharger" un article a du sens (voir dechargerArticle plus
// bas) : au-delà, l'article est déjà physiquement avec le livreur.
const STATUTS_DECHARGE_AUTORISEE = new Set([
  "CREATED",
  "PAYMENT_PENDING",
  "PAYMENT_CONFIRMED",
  "ACCEPTED",
  "PREPARING",
  "READY_FOR_PICKUP",
]);

// Reflet côté écran de ALLOWED_TRANSITIONS (orders.service.ts) — seulement
// les transitions qu'un membre de l'équipe déclenche lui-même ; la
// confirmation de réception reste un geste de l'acheteur. Circuit adapté au
// paiement au moment de la commande (mobile money).
const TRANSITIONS_STAFF: Record<string, { cible: string; cle: string; annulation?: boolean }[]> = {
  // Demande de facture proforma (7 déc. 2026) — la boutique peut décliner
  // une demande (rupture de stock, article retiré...) avant même que
  // l'acheteur ne confirme ; voir OrdersService (ALLOWED_TRANSITIONS).
  PROFORMA_REQUESTED: [{ cible: "CANCELLED", cle: "action_annuler", annulation: true }],
  CREATED: [
    { cible: "PAYMENT_PENDING", cle: "gcmd_marquerPaiementAttente" },
    { cible: "CANCELLED", cle: "action_annuler", annulation: true },
  ],
  PAYMENT_PENDING: [
    { cible: "PAYMENT_CONFIRMED", cle: "gcmd_confirmerPaiement" },
    { cible: "CANCELLED", cle: "action_annuler", annulation: true },
  ],
  PAYMENT_CONFIRMED: [
    { cible: "ACCEPTED", cle: "gcmd_accepterCommande" },
    { cible: "CANCELLED", cle: "action_annuler", annulation: true },
  ],
  ACCEPTED: [
    { cible: "PREPARING", cle: "gcmd_commencerPreparation" },
    { cible: "CANCELLED", cle: "action_annuler", annulation: true },
  ],
  PREPARING: [{ cible: "READY_FOR_PICKUP", cle: "statut_preteEnlevement" }],
  READY_FOR_PICKUP: [{ cible: "PICKED_UP", cle: "statut_recupereeLivreur" }],
  PICKED_UP: [{ cible: "IN_TRANSIT", cle: "statut_enLivraison" }],
  IN_TRANSIT: [{ cible: "DELIVERED_DECLARED", cle: "gcmd_declarerLivraison" }],
};

// Second circuit (reflet de ALLOWED_TRANSITIONS_PAIEMENT_LIVRAISON,
// orders.service.ts, 10 nov. 2026 point 2) — pour les commandes payées en
// espèces à la livraison : rien à confirmer avant que le livreur ait
// effectivement remis l'argent, donc la boutique accepte et prépare
// directement, et la confirmation de paiement est demandée une fois la
// commande en route, juste avant de déclarer la livraison.
const TRANSITIONS_STAFF_PAIEMENT_LIVRAISON: Record<string, { cible: string; cle: string; annulation?: boolean }[]> = {
  PROFORMA_REQUESTED: [{ cible: "CANCELLED", cle: "action_annuler", annulation: true }],
  CREATED: [
    { cible: "ACCEPTED", cle: "gcmd_accepterCommande" },
    { cible: "CANCELLED", cle: "action_annuler", annulation: true },
  ],
  ACCEPTED: [
    { cible: "PREPARING", cle: "gcmd_commencerPreparation" },
    { cible: "CANCELLED", cle: "action_annuler", annulation: true },
  ],
  PREPARING: [{ cible: "READY_FOR_PICKUP", cle: "statut_preteEnlevement" }],
  READY_FOR_PICKUP: [{ cible: "PICKED_UP", cle: "statut_recupereeLivreur" }],
  PICKED_UP: [{ cible: "IN_TRANSIT", cle: "statut_enLivraison" }],
  IN_TRANSIT: [{ cible: "PAYMENT_CONFIRMED", cle: "gcmd_confirmerPaiementLivraison" }],
  PAYMENT_CONFIRMED: [{ cible: "DELIVERED_DECLARED", cle: "gcmd_declarerLivraison" }],
};

/** Choisit le circuit de transitions à afficher selon le mode de paiement
 * annoncé par l'acheteur à la commande, OU dès que la commande comporte au
 * moins un échéancier (paiement échelonné, 26 nov. 2026 — la marchandise
 * part avant que le règlement soit complet, exactement comme pour le
 * paiement à la livraison) — même logique que circuitSuivi() côté API
 * (orders.service.ts), jamais recalculée indépendamment. */
function transitionsPour(so: ShopOrder): { cible: string; cle: string; annulation?: boolean }[] {
  const circuit =
    paiementDe(so)?.method === "CASH_ON_DELIVERY" || so.echelonnements.length > 0
      ? TRANSITIONS_STAFF_PAIEMENT_LIVRAISON
      : TRANSITIONS_STAFF;
  return circuit[so.status] ?? [];
}

const CLES_STATUT: Record<string, string> = {
  PROFORMA_REQUESTED: "statut_proformaDemandee",
  CREATED: "statut_creee",
  PAYMENT_PENDING: "statut_paiementAttente",
  PAYMENT_CONFIRMED: "statut_paiementConfirme",
  ACCEPTED: "gcmd_statutAcceptee",
  PREPARING: "statut_enPreparation",
  READY_FOR_PICKUP: "statut_preteEnlevement",
  PICKED_UP: "statut_recupereeLivreur",
  IN_TRANSIT: "statut_enLivraison",
  DELIVERED_DECLARED: "statut_livraisonDeclaree",
  RECEIVED_CONFIRMED: "gcmd_statutReceptionConfirmeeAcheteur",
  CLOSED: "statut_terminee",
  CANCELLED: "statut_annulee",
  DISPUTED: "statut_enLitige",
  RETURN_REQUESTED: "statut_retourDemande",
  REFUNDED: "statut_remboursee",
};

const HUMEUR_PAR_STATUT: Record<string, "paye" | "attente" | "alerte" | "neutre"> = {
  PROFORMA_REQUESTED: "attente",
  CREATED: "attente",
  PAYMENT_PENDING: "attente",
  CANCELLED: "alerte",
  DISPUTED: "alerte",
  RETURN_REQUESTED: "alerte",
  REFUNDED: "alerte",
  PAYMENT_CONFIRMED: "paye",
  RECEIVED_CONFIRMED: "paye",
  CLOSED: "paye",
};

function CommandesContent() {
  const { currentShop } = useShop();
  const { t } = useLocale();
  const [commandes, setCommandes] = useState<ShopOrder[]>([]);
  const [livreurs, setLivreurs] = useState<Livreur[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  // Signature électronique (7 déc. 2026) — réglage de page, lu au moment de
  // chaque envoi par partagerFactureWhatsapp ci-dessous : plus pratique
  // qu'une case à cocher par commande pour un geste répété plusieurs fois
  // par jour, tout en restant un choix explicite (jamais déduit de la seule
  // présence d'une signature en Paramètres — voir
  // CommercialDocument.signatureIncluse côté API).
  const [inclureSignature, setInclureSignature] = useState(false);
  const [litigeOuvertPour, setLitigeOuvertPour] = useState<string | null>(null);
  const [motifLitige, setMotifLitige] = useState("");
  // "Décharger" un article (4 déc. 2026) — clé composite shopOrderId:lineId
  // (une seule ligne déchargeable à la fois, même limite qu'un seul litige
  // ouvert à la fois ci-dessus).
  const [dechargeOuvertPour, setDechargeOuvertPour] = useState<string | null>(null);
  const [motifDecharge, setMotifDecharge] = useState("");
  const [exportEnCours, setExportEnCours] = useState(false);
  const [selectionLivreur, setSelectionLivreur] = useState<Record<string, string>>({});

  // Paiement échelonné (26 nov. 2026) — constater un encaissement de tranche
  // est une action financière, même trio de rôles que le dépôt de preuve de
  // paiement des factures/Boost (pas STOCK_KEEPER/SALES_LEAD, qui peuvent
  // faire avancer une commande mais pas constater un encaissement) — voir
  // ShopOrdersController.marquerTranchePayee côté API.
  const peutGererEchelonnement = ["OWNER", "MANAGER", "ACCOUNTANT"].includes(currentShop?.myRole ?? "");

  // 21 nov. 2026, retour propriétaire — même motif que Catalogue : "la page
  // doit présenter une ligne résumée ... qu'on peut dérouler ... pour une
  // bonne gestion d'espace", généralisé ici à Commandes (1ʳᵉ priorité donnée
  // par le propriétaire pour ce motif, parmi tous les écrans à liste de la
  // plateforme). Chaque commande est repliée par défaut (contact, livreur,
  // articles et actions masqués), ne laissant qu'une ligne résumée —
  // numéro, acheteur, date, montant, statut. Plusieurs commandes peuvent
  // être dépliées à la fois (pas un accordéon à un seul volet).
  const [commandesOuvertes, setCommandesOuvertes] = useState<Set<string>>(new Set());

  // Filtres Marketplace / Partenaires / Demandes de proforma (7 déc. 2026,
  // 1ᵉʳ volet) — une commande "partenaire" se reconnaît à son paiement
  // PARTNER_CREDIT (voir paiementDe ci-dessus) : fiable même pour une
  // commande antérieure au multi-boutiques (6ᵉ volet), qui a toujours un
  // paiement PARTNER_CREDIT unique côté Order. "Demandes de proforma" est un
  // STATUT (PROFORMA_REQUESTED), orthogonal à marketplace/partenaire — une
  // demande de proforma reste classée "proforma" même si elle émane d'un
  // partenaire, le filtre proforma ayant priorité pour que la boutique voie
  // toutes ses demandes en attente d'un coup d'œil, peu importe l'acheteur.
  const [filtre, setFiltre] = useState<"TOUTES" | "MARKETPLACE" | "PARTENAIRES" | "PROFORMA">("TOUTES");

  function correspondAuFiltre(so: ShopOrder): boolean {
    if (filtre === "TOUTES") return true;
    if (filtre === "PROFORMA") return so.status === "PROFORMA_REQUESTED";
    const estPartenaire = paiementDe(so)?.method === "PARTNER_CREDIT";
    return filtre === "PARTENAIRES" ? estPartenaire : !estPartenaire;
  }

  const commandesAffichees = commandes.filter(correspondAuFiltre);

  function basculerCommande(id: string) {
    setCommandesOuvertes((prev) => {
      const suivant = new Set(prev);
      if (suivant.has(id)) suivant.delete(id);
      else suivant.add(id);
      return suivant;
    });
  }

  async function exporter() {
    if (!currentShop) return;
    setExportEnCours(true);
    setErreur(null);
    try {
      await telechargerFichier(`/shops/${currentShop.id}/orders/export`, "mes-commandes-eleganz.xlsx");
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("fact_exportImpossible"));
    } finally {
      setExportEnCours(false);
    }
  }

  function recharger() {
    if (!currentShop) return;
    setChargement(true);
    api
      .get<ShopOrder[]>(`/shops/${currentShop.id}/orders`)
      .then(setCommandes)
      .catch((err) =>
        setErreur(
          err instanceof ApiError && err.statusCode === 403
            ? t("gcmd_reserveEquipe")
            : err instanceof Error
              ? err.message
              : t("cmd_erreurGenerique"),
        ),
      )
      .finally(() => setChargement(false));
  }

  useEffect(recharger, [currentShop]);

  useEffect(() => {
    if (!currentShop) return;
    api
      .get<Livreur[]>(`/shops/${currentShop.id}/drivers`)
      .then((tous) => setLivreurs(tous.filter((l) => l.active)))
      .catch(() => {
        // Non bloquant : la liste des livreurs n'existe que pour le
        // sélecteur d'affectation, son indisponibilité ne doit pas empêcher
        // de consulter ou traiter les commandes.
      });
  }, [currentShop]);

  async function affecterLivreur(shopOrderId: string) {
    const shopDriverId = selectionLivreur[shopOrderId];
    if (!shopDriverId) return;
    setEnCours(shopOrderId);
    setErreur(null);
    try {
      await api.post(`/shops/${currentShop!.id}/orders/${shopOrderId}/driver`, { shopDriverId });
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_affectationImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  async function retirerLivreur(shopOrderId: string) {
    setEnCours(shopOrderId);
    setErreur(null);
    try {
      await api.post(`/shops/${currentShop!.id}/orders/${shopOrderId}/driver`, { shopDriverId: null });
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_retraitImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  async function changerStatut(shopOrderId: string, cible: string) {
    // Code de livraison (18 oct. 2026, audit "preuve de livraison
    // simulée/placeholder") : exigé côté API uniquement pour cette
    // transition précise — voir OrdersService.transitionStatus. On le
    // demande ici au moment de l'action plutôt que d'ajouter un champ
    // permanent au formulaire, qui ne servirait que sur cette seule
    // transition parmi toutes celles de TRANSITIONS_STAFF.
    let deliveryCode: string | undefined;
    if (cible === "DELIVERED_DECLARED") {
      const saisie = window.prompt(t("gcmd_demanderCodeLivraison"));
      if (saisie === null) return;
      deliveryCode = saisie.trim();
    }
    setEnCours(shopOrderId);
    setErreur(null);
    try {
      await api.patch(`/shops/${currentShop!.id}/orders/${shopOrderId}/status`, { status: cible, deliveryCode });
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_changementStatutImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  async function marquerTranchePayee(so: ShopOrder, echelonnementId: string, trancheId: string) {
    setEnCours(so.id);
    setErreur(null);
    try {
      await api.post(
        `/shops/${currentShop!.id}/orders/${so.id}/echelonnements/${echelonnementId}/tranches/${trancheId}/marquer-payee`,
      );
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_marquerTranchePayeeImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  async function signalerLitige(shopOrderId: string) {
    if (!motifLitige.trim()) return;
    setEnCours(shopOrderId);
    setErreur(null);
    try {
      await api.post(`/shops/${currentShop!.id}/orders/${shopOrderId}/dispute`, { reason: motifLitige.trim() });
      setLitigeOuvertPour(null);
      setMotifLitige("");
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_ouvertureLitigeImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  /**
   * "Décharger" un article d'une commande reçue (4 déc. 2026, demande : "on
   * doit avoir la possibilité de décharger un article ou un produit avec une
   * motivation ou motif explicatif retourné à l'acheteur") — voir
   * OrdersService.dechargerLigne : restitue le stock, réduit le sous-total
   * de la sous-commande, et notifie l'acheteur du motif. Le reste de la
   * commande continue normalement.
   */
  async function dechargerArticle(shopOrderId: string, lineId: string) {
    if (!motifDecharge.trim()) return;
    setEnCours(shopOrderId);
    setErreur(null);
    try {
      await api.post(`/shops/${currentShop!.id}/orders/${shopOrderId}/lines/${lineId}/decharger`, {
        motif: motifDecharge.trim(),
      });
      setDechargeOuvertPour(null);
      setMotifDecharge("");
      recharger();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_dechargerImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  async function imprimerBonLivraison(shopOrderId: string) {
    setErreur(null);
    try {
      const document = await api.post<{ id: string }>(
        `/shops/${currentShop!.id}/documents/shop-order/${shopOrderId}`,
        { type: "DELIVERY_NOTE" },
      );
      await ouvrirDocumentPdf(`/shops/${currentShop!.id}/documents/${document.id}/pdf`);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_generationDocumentImpossible"));
    }
  }

  /**
   * Ouvrir/télécharger directement le PDF de la proforma (7 déc. 2026, 2ᵉ
   * volet) — à côté du bouton "Envoyer par WhatsApp" existant, pour la
   * boutique qui veut consulter ou imprimer la facture proforma sans passer
   * par WhatsApp (ex. la remettre en main propre, l'envoyer par un autre
   * canal). Même route/génération que envoyerProformaWhatsapp (type
   * PROFORMA, respecte le réglage "inclure la signature"), mais ouvre le PDF
   * directement au lieu de composer un message WhatsApp — même motif que
   * imprimerBonLivraison ci-dessus.
   */
  async function telechargerProforma(shopOrderId: string) {
    setEnCours(shopOrderId);
    setErreur(null);
    try {
      const document = await api.post<{ id: string }>(
        `/shops/${currentShop!.id}/documents/shop-order/${shopOrderId}`,
        { type: "PROFORMA", inclureSignature },
      );
      await ouvrirDocumentPdf(`/shops/${currentShop!.id}/documents/${document.id}/pdf`);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("gcmd_generationDocumentImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  /**
   * Partage la facture par WhatsApp (12 nov. 2026, demande : "donner la
   * possibilité à la boutique de partager la facture après paiement
   * effectif via whatsapp automatiquement au numéro whatsapp renseigné par
   * le client"). Option choisie par l'utilisateur : bouton "Partager" en 1
   * clic, gratuit — génère la facture, ouvre WhatsApp pré-adressé au client
   * avec un lien de consultation, l'envoi final reste un geste manuel de la
   * boutique (pas d'automatisation complète, qui exigerait un compte
   * WhatsApp Business API payant que l'utilisateur devrait créer lui-même).
   *
   * La fenêtre WhatsApp est ouverte de façon SYNCHRONE au clic (même
   * raisonnement que ouvrirDocumentPdf dans lib/pdf.ts) pour ne pas être
   * bloquée par les bloqueurs de popup des navigateurs mobiles, puis
   * redirigée vers le lien wa.me une fois la facture générée.
   */
  async function partagerFactureWhatsapp(so: ShopOrder) {
    // Repli sur buyerPhone (4 déc. 2026, retour client : le bouton n'était
    // visible que si le champ WhatsApp dédié était rempli, ce qui le rendait
    // quasiment toujours absent en pratique) — même repli déjà utilisé côté
    // API pour construire `customerPhone` sur les documents (voir
    // DocumentsService.renderPdfPublic/listForShop) : à défaut d'un numéro
    // WhatsApp distinct, le téléphone renseigné sert de numéro de contact.
    const numero = so.order.buyerWhatsapp || so.order.buyerPhone;
    if (!numero) return;
    let fenetre: Window | null = null;
    try {
      fenetre = window.open("", "_blank");
    } catch {
      fenetre = null;
    }
    setEnCours(so.id);
    setErreur(null);
    try {
      const document = await api.post<{ id: string }>(
        `/shops/${currentShop!.id}/documents/shop-order/${so.id}`,
        { type: "INVOICE_INTERNAL", inclureSignature },
      );
      const lienFacture = construireUrlPdfPublique(document.id);
      const nomClient = so.order.buyer?.fullName ?? t("gcmd_acheteurFallback");
      const message = t("gcmd_messageWhatsappFacture")
        .replace("{{client}}", nomClient)
        .replace("{{boutique}}", currentShop!.name)
        .replace("{{lien}}", lienFacture);
      ouvrirPartageWhatsapp(fenetre, numero, message);
    } catch (err) {
      fenetre?.close();
      setErreur(err instanceof ApiError ? err.message : t("gcmd_generationDocumentImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  /**
   * Envoie la facture PROFORMA par WhatsApp (7 déc. 2026, 3ᵉ volet) — même
   * mécanisme que partagerFactureWhatsapp ci-dessus (type de document et
   * message différents), pour une demande encore PROFORMA_REQUESTED :
   * l'acheteur reçoit le devis et pourra confirmer sa commande depuis "Mes
   * commandes" dès qu'il l'a reçu.
   */
  async function envoyerProformaWhatsapp(so: ShopOrder) {
    const numero = so.order.buyerWhatsapp || so.order.buyerPhone;
    if (!numero) return;
    let fenetre: Window | null = null;
    try {
      fenetre = window.open("", "_blank");
    } catch {
      fenetre = null;
    }
    setEnCours(so.id);
    setErreur(null);
    try {
      const document = await api.post<{ id: string }>(
        `/shops/${currentShop!.id}/documents/shop-order/${so.id}`,
        { type: "PROFORMA", inclureSignature },
      );
      const lienFacture = construireUrlPdfPublique(document.id);
      const nomClient = so.order.buyer?.fullName ?? t("gcmd_acheteurFallback");
      const message = t("gcmd_messageWhatsappProforma")
        .replace("{{client}}", nomClient)
        .replace("{{boutique}}", currentShop!.name)
        .replace("{{lien}}", lienFacture);
      ouvrirPartageWhatsapp(fenetre, numero, message);
    } catch (err) {
      fenetre?.close();
      setErreur(err instanceof ApiError ? err.message : t("gcmd_generationDocumentImpossible"));
    } finally {
      setEnCours(null);
    }
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <h1 className={styles.titre}>{t("gcmd_titre")}</h1>
        <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem" }}>
            <input
              type="checkbox"
              checked={inclureSignature}
              onChange={(e) => setInclureSignature(e.target.checked)}
            />
            <span>{t("gcmd_inclureSignature")}</span>
          </label>
          <button className={styles.boutonAction} onClick={exporter} disabled={exportEnCours}>
            {exportEnCours ? "…" : t("fact_exporterExcel")}
          </button>
        </div>
      </div>
      <div className={styles.filtres} style={{ marginBottom: "var(--espace-4)" }}>
        {(["TOUTES", "MARKETPLACE", "PARTENAIRES", "PROFORMA"] as const).map((f) => (
          <button
            key={f}
            className={`${styles.filtreBouton} ${filtre === f ? styles.filtreBoutonActif : ""}`}
            onClick={() => setFiltre(f)}
          >
            {t(
              f === "TOUTES"
                ? "gcmd_filtreToutes"
                : f === "MARKETPLACE"
                  ? "gcmd_filtreMarketplace"
                  : f === "PARTENAIRES"
                    ? "gcmd_filtrePartenaires"
                    : "gcmd_filtreProforma",
            )}
          </button>
        ))}
      </div>
      {erreur && <div className={styles.erreur}>{erreur}</div>}

      {chargement ? (
        <p>{t("commun_chargement")}</p>
      ) : commandes.length === 0 ? (
        <p className={styles.messageVide}>{t("gcmd_aucuneCommande")}</p>
      ) : commandesAffichees.length === 0 ? (
        <p className={styles.messageVide}>{t("commun_aucuneCommandeFiltre")}</p>
      ) : (
        commandesAffichees.map((so) => {
          const estOuverte = commandesOuvertes.has(so.id);
          return (
          <div className={styles.commande} key={so.id}>
            <div className={styles.entete}>
              <span style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={styles.boutonChevron}
                  onClick={() => basculerCommande(so.id)}
                  aria-expanded={estOuverte}
                  aria-label={estOuverte ? t("gcmd_replierCommande") : t("gcmd_deplierCommande")}
                  title={estOuverte ? t("gcmd_replierCommande") : t("gcmd_deplierCommande")}
                >
                  <span aria-hidden="true">{estOuverte ? "▾" : "▸"}</span>
                </button>
                {/* Le nom/résumé (texte purement informatif) agrandit la zone
                    cliquable au-delà du petit chevron — même motif que
                    Catalogue (21 nov. 2026). */}
                <strong onClick={() => basculerCommande(so.id)} style={{ cursor: "pointer" }}>
                  {t("lit_commandeNum").replace("{{id}}", so.order.id.slice(0, 8))}
                </strong>
                <span
                  className={styles.resume}
                  onClick={() => basculerCommande(so.id)}
                  style={{ cursor: "pointer" }}
                >
                  {(so.order.buyer?.fullName ?? t("gcmd_acheteurFallback"))} · {formatDate(so.order.createdAt)} ·{" "}
                  {formatMoney(Number(so.subtotal))}
                </span>
              </span>
              <StatusTag
                label={CLES_STATUT[so.status] ? t(CLES_STATUT[so.status]) : so.status}
                humeur={HUMEUR_PAR_STATUT[so.status] ?? "neutre"}
              />
            </div>
            {estOuverte && (
            <>
            {(so.order.buyerWhatsapp ||
              so.order.buyerPhone ||
              so.order.deliveryCommune ||
              so.order.deliveryQuartier ||
              so.order.deliveryAvenue ||
              so.order.deliveryRepere ||
              so.order.deliveryNote ||
              so.order.proformaComment ||
              paiementDe(so)) && (
              <div className={styles.contact}>
                <div className={styles.contactLigne}>
                  <strong>{so.order.buyer?.fullName ?? t("gcmd_acheteurFallback")}</strong>
                  {so.order.buyerWhatsapp && (
                    <a
                      className={styles.lienWhatsapp}
                      href={construireLienWhatsapp(so.order.buyerWhatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("gcmd_whatsappPrefix")} {so.order.buyerWhatsapp}
                    </a>
                  )}
                  {so.order.buyerPhone && <span>{t("gcmd_telPrefix")} {so.order.buyerPhone}</span>}
                </div>
                {(so.order.deliveryCommune || so.order.deliveryQuartier || so.order.deliveryAvenue || so.order.deliveryRepere) && (
                  <div className={styles.contactAdresse}>
                    {t("gcmd_livraisonPrefix")}{" "}
                    {[so.order.deliveryAvenue, so.order.deliveryQuartier, so.order.deliveryCommune]
                      .filter(Boolean)
                      .join(", ")}
                    {so.order.deliveryRepere ? ` — ${t("gcmd_reperePrefix")} ${so.order.deliveryRepere}` : ""}
                  </div>
                )}
                {so.order.deliveryNote && (
                  <div className={styles.contactAdresse}>
                    {t("gcmd_notePrefix")} {so.order.deliveryNote}
                  </div>
                )}
                {/* Commentaire à la demande de proforma (7 déc. 2026, 4ᵉ
                    volet) — seulement pertinent tant que la demande n'est pas
                    encore devenue une vraie commande (voir Order.
                    proformaComment : jamais effacé après confirmation, donc
                    on le cache une fois la commande réelle en cours, pour ne
                    pas laisser un commentaire d'origine se faire passer pour
                    une instruction toujours active). */}
                {so.status === "PROFORMA_REQUESTED" && so.order.proformaComment && (
                  <div className={styles.contactAdresse}>
                    {t("gcmd_commentaireProformaPrefix")} {so.order.proformaComment}
                  </div>
                )}
                {paiementDe(so) && (
                  <div className={styles.contactAdresse}>
                    {t("gcmd_paiementPrefix")}{" "}
                    {paiementDe(so)!.method === "PARTNER_CREDIT"
                      ? t("gcmd_modePaiementPartenaire")
                      : paiementDe(so)!.method === "MOBILE_MONEY"
                        ? t("cmd_modePaiementMobileMoney")
                        : t("cmd_modePaiementCash")}
                  </div>
                )}
              </div>
            )}
            {!["CLOSED", "CANCELLED", "REFUNDED", "PROFORMA_REQUESTED"].includes(so.status) && (
              <div className={styles.contact}>
                <div className={styles.contactLigne}>
                  <strong>{t("gcmd_livreurLabel")}</strong>
                  <span>{so.shopDriver ? so.shopDriver.fullName : t("gcmd_pasAffecte")}</span>
                </div>
                <div className={styles.contactLigne}>
                  <select
                    value={selectionLivreur[so.id] ?? ""}
                    disabled={enCours === so.id}
                    onChange={(e) =>
                      setSelectionLivreur((v) => ({ ...v, [so.id]: e.target.value }))
                    }
                  >
                    <option value="">
                      {livreurs.length === 0 ? t("gcmd_aucunLivreurVoirLivreurs") : t("gcmd_choisirLivreur")}
                    </option>
                    {livreurs.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.fullName}
                        {l.phone ? ` — ${l.phone}` : ""}
                        {l.vehicleType ? ` (${l.vehicleType})` : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    className={styles.boutonAction}
                    disabled={enCours === so.id || !selectionLivreur[so.id]}
                    onClick={() => affecterLivreur(so.id)}
                  >
                    {so.shopDriver ? t("gcmd_changerLivreur") : t("gcmd_affecter")}
                  </button>
                  {so.shopDriver && (
                    <button
                      className={`${styles.boutonAction} ${styles.boutonAnnuler}`}
                      disabled={enCours === so.id}
                      onClick={() => retirerLivreur(so.id)}
                    >
                      {t("gcmd_retirerAffectation")}
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className={styles.corps}>
              {(() => {
                // "Décharger" un article (4 déc. 2026) — voir
                // OrdersService.dechargerLigne : n'a de sens qu'avant que la
                // commande parte en livraison, et jamais pour le dernier
                // article actif restant (annuler toute la commande à la
                // place, voir le bouton plus bas).
                const peutDecharger = STATUTS_DECHARGE_AUTORISEE.has(so.status);
                const lignesActives = so.lines.filter((l) => !l.dechargeAt);
                return so.lines.map((l) => (
                  <div key={l.id}>
                    <div className={`${styles.ligne} ${l.dechargeAt ? styles.ligneDechargee : ""}`}>
                      <span>
                        {[l.variant.product.name, l.variant.size, l.variant.color].filter(Boolean).join(" — ")} ×{" "}
                        {l.quantity}
                      </span>
                      <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span className="chiffre">{formatMoney(l.quantity * Number(l.unitPrice))}</span>
                        {!l.dechargeAt && peutDecharger && lignesActives.length > 1 && (
                          <button
                            type="button"
                            className={styles.boutonDecharger}
                            title={t("gcmd_dechargerTitre")}
                            disabled={enCours === so.id}
                            onClick={() => {
                              setDechargeOuvertPour(l.id);
                              setMotifDecharge("");
                            }}
                          >
                            {t("gcmd_decharger")}
                          </button>
                        )}
                      </span>
                    </div>
                    {l.dechargeAt && (
                      <div className={styles.motifDecharge}>
                        ⚠ {t("gcmd_articleDecharge")} — {t("gcmd_motifPrefix")} {l.dechargeMotif}
                      </div>
                    )}
                    {dechargeOuvertPour === l.id && (
                      <div className={styles.corps} style={{ padding: "var(--espace-2) 0" }}>
                        <textarea
                          className={styles.motifLitige}
                          placeholder={t("gcmd_placeholderMotifDecharge")}
                          value={motifDecharge}
                          onChange={(e) => setMotifDecharge(e.target.value)}
                          rows={2}
                        />
                        <div className={styles.actions} style={{ padding: 0, border: "none" }}>
                          <button
                            className={styles.boutonAction}
                            disabled={enCours === so.id || !motifDecharge.trim()}
                            onClick={() => dechargerArticle(so.id, l.id)}
                          >
                            {t("gcmd_confirmerDecharge")}
                          </button>
                          <button
                            className={styles.boutonAction}
                            onClick={() => {
                              setDechargeOuvertPour(null);
                              setMotifDecharge("");
                            }}
                          >
                            {t("action_annuler")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ));
              })()}
              <div className={styles.ligne} style={{ fontWeight: 600 }}>
                <span>{t("gcmd_sousTotal")}</span>
                <span className="chiffre">{formatMoney(Number(so.subtotal))}</span>
              </div>
            </div>
            {so.echelonnements.length > 0 && (
              <div className={styles.corps}>
                {so.echelonnements.map((ech) => (
                  <div key={ech.id} style={{ marginBottom: "var(--espace-2)" }}>
                    <div style={{ fontWeight: 600, marginBottom: "4px" }}>
                      {t("cmd_echeancierTitre").replace("{{article}}", ech.product.name)}
                    </div>
                    {ech.tranches.map((tr) => {
                      const enRetard = tr.statut === "A_PAYER" && new Date(tr.dateEcheance) < new Date();
                      return (
                        <div className={styles.ligne} key={tr.id}>
                          <span>
                            {t("cmd_echeancierTranche").replace("{{numero}}", String(tr.numero))} —{" "}
                            {formatDate(tr.dateEcheance)}
                          </span>
                          <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <span className="chiffre">{formatMoney(Number(tr.montant))}</span>
                            {tr.statut === "PAYEE" ? (
                              <StatusTag label={t("cmd_echeancierPayee")} humeur="paye" />
                            ) : (
                              <>
                                {enRetard && <StatusTag label={t("cmd_echeancierEnRetard")} humeur="alerte" />}
                                {peutGererEchelonnement && (
                                  <button
                                    className={styles.boutonAction}
                                    disabled={enCours === so.id}
                                    onClick={() => marquerTranchePayee(so, ech.id, tr.id)}
                                  >
                                    {t("gcmd_marquerTranchePayee")}
                                  </button>
                                )}
                              </>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
            <div className={styles.actions}>
              {transitionsPour(so).map((transition) => (
                <button
                  key={transition.cible}
                  className={`${styles.boutonAction} ${transition.annulation ? styles.boutonAnnuler : ""}`}
                  disabled={enCours === so.id}
                  onClick={() => changerStatut(so.id, transition.cible)}
                >
                  {t(transition.cle)}
                </button>
              ))}
              {so.status !== "PROFORMA_REQUESTED" && (
                <button className={styles.boutonAction} onClick={() => imprimerBonLivraison(so.id)}>
                  {t("gcmd_imprimerBonLivraison")}
                </button>
              )}
              {so.status === "PROFORMA_REQUESTED" && (so.order.buyerWhatsapp || so.order.buyerPhone) && (
                <button
                  className={styles.boutonAction}
                  disabled={enCours === so.id}
                  onClick={() => envoyerProformaWhatsapp(so)}
                >
                  {t("gcmd_envoyerProformaWhatsapp")}
                </button>
              )}
              {so.status === "PROFORMA_REQUESTED" && (
                <button
                  className={styles.boutonAction}
                  disabled={enCours === so.id}
                  onClick={() => telechargerProforma(so.id)}
                >
                  {t("gcmd_telechargerProforma")}
                </button>
              )}
              {HUMEUR_PAR_STATUT[so.status] === "paye" && (so.order.buyerWhatsapp || so.order.buyerPhone) && (
                <button
                  className={styles.boutonAction}
                  disabled={enCours === so.id}
                  onClick={() => partagerFactureWhatsapp(so)}
                >
                  {t("gcmd_partagerFactureWhatsapp")}
                </button>
              )}
              {!["DISPUTED", "CANCELLED", "REFUNDED", "CLOSED", "PROFORMA_REQUESTED"].includes(so.status) && (
                <button
                  className={`${styles.boutonAction} ${styles.boutonAnnuler}`}
                  onClick={() => {
                    setLitigeOuvertPour(so.id);
                    setMotifLitige("");
                  }}
                >
                  {t("gcmd_signalerLitige")}
                </button>
              )}
            </div>
            {litigeOuvertPour === so.id && (
              <div className={styles.corps}>
                <textarea
                  className={styles.motifLitige}
                  placeholder={t("gcmd_placeholderMotifLitige")}
                  value={motifLitige}
                  onChange={(e) => setMotifLitige(e.target.value)}
                  rows={3}
                />
                <div className={styles.actions} style={{ padding: 0, border: "none" }}>
                  <button
                    className={styles.boutonAction}
                    disabled={enCours === so.id || !motifLitige.trim()}
                    onClick={() => signalerLitige(so.id)}
                  >
                    {t("gcmd_envoyerAdministration")}
                  </button>
                  <button
                    className={styles.boutonAction}
                    onClick={() => {
                      setLitigeOuvertPour(null);
                      setMotifLitige("");
                    }}
                  >
                    {t("action_annuler")}
                  </button>
                </div>
              </div>
            )}
            </>
            )}
          </div>
          );
        })
      )}
    </div>
  );
}

export default function CommandesPage() {
  return (
    <ProtectedGestionPage>
      <CommandesContent />
    </ProtectedGestionPage>
  );
}
