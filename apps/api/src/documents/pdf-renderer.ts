// Import CommonJS correct même sans `esModuleInterop` (le type pdfkit est
// déclaré en `export =`) — c'est l'absence de cet interop qui causait le
// "pdfkit_1.default is not a constructor" en production : TypeScript
// compilait `import PDFDocument from "pdfkit"` en `require("pdfkit").default`,
// qui n'existe pas sur un module CommonJS classique comme pdfkit.
import PDFDocument = require("pdfkit");

export interface LigneDocumentPdf {
  label: string;
  quantity: number;
  unitPrice: number;
}

export interface PaiementDocumentPdf {
  method: string;
  amount: number;
}

/**
 * Identité fiscale et juridique de la boutique (14 nov. 2026, prompt
 * "AJOUTER les identifications fiscales et juridiques de la boutique") —
 * reprend les mêmes champs que le module Finance ("Règles fiscales"). Affiché
 * dès que la boutique a renseigné au moins une information ici (voir
 * `possedeInfosFiscales` dans documents.service.ts) — indépendamment de
 * `normalisationAutoDeclaree`, qui ne pilote plus que le texte de bas de page
 * (facture normalisée façon DGI vs document interne).
 */
export interface IdentiteFiscaleDocumentPdf {
  fiscalLegalName?: string | null;
  fiscalLegalForm?: string | null;
  fiscalIdNumber?: string | null;
  // RCCM — Registre du Commerce et du Crédit Mobilier (7 déc. 2026) :
  // identifiant distinct de `fiscalIdNumber` (NIF), affiché à part.
  fiscalRccm?: string | null;
  fiscalAddress?: string | null;
  fiscalJurisdiction?: string | null;
  fiscalRegime?: string | null;
  fiscalVatRegistered?: boolean | null;
  // Taux de TVA en % (7 déc. 2026) — décompose `totalAmount` (déjà TTC) en
  // HT/TVA/TTC sur le document quand renseigné ; ne modifie jamais le total
  // lui-même.
  fiscalVatRate?: number | null;
}

export interface DonneesDocumentPdf {
  shopName: string;
  documentTypeLabel: string;
  number: string;
  createdAt: Date;
  currency: string;
  lines: LigneDocumentPdf[];
  payments?: PaiementDocumentPdf[];
  /**
   * Note affichée à la place du détail des paiements quand aucun paiement
   * réel n'est encore enregistré (commandes Marketplace : le règlement se
   * fait à la livraison, aucune intégration de paiement n'est branchée
   * encore — décision #2). Ne jamais inventer un paiement confirmé.
   */
  noteReglement?: string;
  totalAmount: number;
  isFiscallyHomologated: boolean;
  /**
   * Identité de la boutique sur le document (prompt du 12 oct. 2026) —
   * personnalisable par chaque vendeur, tous facultatifs. `shopLogoUrl`
   * n'est utilisé que si l'image a pu être récupérée au préalable par
   * l'appelant (voir `recupererLogo` / `documents.service.ts`) : le rendu
   * PDF lui-même ne fait jamais d'accès réseau.
   */
  shopAddress?: string | null;
  shopPhone?: string | null;
  shopLogo?: Buffer | null;
  /**
   * En-tête personnalisé (20 nov. 2026, étalage du champ déjà livré pour le
   * portail Institution) — affiché juste après le nom/libellé du document,
   * avant l'adresse. Même principe que `shopFooterNote` : facultatif, jamais
   * de valeur inventée si absent.
   */
  shopHeaderNote?: string | null;
  shopFooterNote?: string | null;
  /**
   * Signature électronique de la boutique (7 déc. 2026) — `signatureImage`
   * n'est fourni que si CE document précis a été généré avec le choix
   * explicite de l'inclure (voir documents.service.ts::rendrerDocumentCharge
   * et CommercialDocument.signatureIncluse) : jamais déduit de la simple
   * présence d'une image en Paramètres. Même principe non-bloquant que
   * `shopLogo` : une image illisible n'empêche jamais la génération du
   * document.
   */
  signatureImage?: Buffer | null;
  signatureLabel?: string | null;
  /**
   * Coordonnées officielles ELEGANZ (Centre de pilotage, section "Paramètres
   * plateforme") — affichées dans la signature fixe en bas de chaque
   * document, en plus de l'identité de la boutique ci-dessus.
   */
  platformWebsite?: string | null;
  platformSupportEmail?: string | null;
  platformSupportPhone?: string | null;
  /**
   * Présentation normalisée auto-déclarée (14 nov. 2026, voir
   * Shop.normalisationAutoDeclaree dans schema.prisma) — active l'affichage
   * du bloc d'identité fiscale ci-dessous et adapte le texte de bas de
   * page. Ne modifie jamais `isFiscallyHomologated` ni le type réel du
   * document (toujours INVOICE_INTERNAL dans ce cas, jamais INVOICE_FISCAL)
   * — ce n'est qu'une présentation plus complète choisie par la boutique
   * elle-même, jamais une déclaration d'homologation DGI réelle. Voir
   * docs/COMPLIANCE_FACTURE_NORMALISEE.md.
   */
  normalisationAutoDeclaree?: boolean;
  identiteFiscale?: IdentiteFiscaleDocumentPdf | null;
  /**
   * Identité du client final (19 nov. 2026, demande : "ajouter à la facture
   * les champs optionnels... identité du client et son numéro phone
   * whatsapp") — toujours facultatif, jamais de valeur inventée : vide pour
   * une vente caisse sans client saisi, rempli depuis `ShopCustomer` (caisse)
   * ou `Order.buyer`/`buyerWhatsapp` (commande Marketplace) sinon. Voir
   * documents.service.ts::rendrerDocumentCharge.
   */
  customerName?: string | null;
  customerPhone?: string | null;
  /**
   * Code-barres (Code128, encode `number` ci-dessus) et QR code (encode le
   * lien public de vérification du document) — même mécanisme non-bloquant
   * que `shopLogo` : générés au préalable par l'appelant
   * (documents.service.ts), jamais ici ; `null` si la génération a échoué ou
   * si le QR ne peut pas être calculé (hôte de la requête inconnu). Le rendu
   * PDF lui-même ne fait toujours aucun accès réseau.
   */
  barcode?: Buffer | null;
  qrCode?: Buffer | null;
  /**
   * Mention "non validé par le vendeur" (7 déc. 2026, 4ᵉ volet du prompt —
   * "donner l'option de télécharger la proforma avec mention non validé par
   * le vendeur en attendant l'envoi par le vendeur de la proforma signée") —
   * utilisée UNIQUEMENT pour le PDF provisoire généré à la demande de
   * l'acheteur avant que la boutique n'ait elle-même émis le document
   * officiel (CommercialDocument), jamais pour un document réellement émis
   * — voir OrdersService.renderProformaProvisoire. `null`/absent partout
   * ailleurs : n'affecte aucun autre document existant.
   */
  watermarkText?: string | null;
}

const LARGEUR_TICKET = 226; // ~80mm, format imprimante de caisse courant (prompt §6)
const MARGE = 16;

function formaterMontant(montant: number, devise: string): string {
  const entier = Math.round(montant);
  const chiffres = Math.abs(entier).toString();
  const groupes: string[] = [];
  for (let i = chiffres.length; i > 0; i -= 3) {
    groupes.unshift(chiffres.slice(Math.max(0, i - 3), i));
  }
  const corps = groupes.join(" ");
  return devise === "CDF" ? `${corps} FC` : `$${montant.toFixed(2)}`;
}

/**
 * Rend un document commercial (ticket, reçu, facture interne, ...) au format
 * PDF adapté à une imprimante de caisse (prompt §6). Ne produit jamais un
 * document marqué fiscalement homologué : `isFiscallyHomologated` est
 * toujours lu depuis la base, jamais déduit ici — voir
 * docs/COMPLIANCE_FACTURE_NORMALISEE.md.
 */
export function renderDocumentPdf(donnees: DonneesDocumentPdf): PDFKit.PDFDocument {
  const doc = new PDFDocument({ size: [LARGEUR_TICKET, 842], margin: MARGE });

  // Logo de la boutique, si elle en a fourni un et qu'il a pu être récupéré
  // (voir documents.service.ts) — jamais bloquant : une image invalide ou
  // trop grande ne doit jamais faire échouer tout le document.
  //
  // Correctif du 19 nov. 2026 (signalé : "le logo chargé se chevauche avec
  // les autres écrits sur la facture") : `doc.y` était passé explicitement
  // comme 3e argument (position absolue), ce qui met pdfkit en mode
  // "absolu" (`inDocumentFlow = typeof y !== "number"` → faux ici) — `doc.y`
  // n'avançait alors JAMAIS de la hauteur réelle du logo, et le
  // `moveDown(0.3)` suivant ne compensait qu'une fraction fixe, insuffisante
  // dès que le logo rendu était plus haut que large. `undefined` explicite
  // à la place garde le mode "flux" (même technique que pour le
  // code-barres/QR plus bas) : `doc.y` avance alors de la hauteur réellement
  // dessinée, quelle que soit la forme du logo.
  if (donnees.shopLogo) {
    try {
      const largeurLogo = 60;
      doc.image(donnees.shopLogo, (LARGEUR_TICKET - largeurLogo) / 2, undefined, { width: largeurLogo });
      doc.moveDown(0.3);
    } catch {
      // Logo illisible (format non supporté, fichier corrompu...) — on
      // continue sans jamais faire planter la génération du document.
    }
  }

  doc.font("Helvetica-Bold").fontSize(12).text(donnees.shopName, { align: "center" });
  doc.font("Helvetica").fontSize(9).text(donnees.documentTypeLabel, { align: "center" });
  // Mention "non validé" (7 déc. 2026) — tout en haut, impossible à manquer,
  // avant même l'identité de la boutique qui suit en-dessous.
  if (donnees.watermarkText) {
    doc.moveDown(0.15);
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#b3261e").text(donnees.watermarkText, { align: "center" });
    doc.fillColor("#000").font("Helvetica");
  }
  if (donnees.shopHeaderNote) {
    doc.font("Helvetica-Oblique").fontSize(7.5).text(donnees.shopHeaderNote, { align: "center" });
    doc.font("Helvetica");
  }
  if (donnees.shopAddress) {
    doc.fontSize(7.5).text(donnees.shopAddress, { align: "center" });
  }
  if (donnees.shopPhone) {
    doc.fontSize(7.5).text(`Tél. ${donnees.shopPhone}`, { align: "center" });
  }

  // Bloc d'identité fiscale — affiché dès que la boutique a renseigné au
  // moins une information fiscale (7 déc. 2026 ; voir le commentaire de
  // `IdentiteFiscaleDocumentPdf` plus haut : découplé de
  // `normalisationAutoDeclaree`, qui ne pilote plus que le texte de bas de
  // page). Jamais affiché par défaut, jamais de donnée inventée :
  // uniquement ce que la boutique a renseigné elle-même dans Paramètres.
  if (donnees.identiteFiscale) {
    const fi = donnees.identiteFiscale;
    doc.moveDown(0.2);
    doc.font("Helvetica").fontSize(7);
    const ligneRaison = [fi.fiscalLegalName, fi.fiscalLegalForm]
      .filter((v): v is string => Boolean(v))
      .join(" — ");
    if (ligneRaison) doc.text(ligneRaison, { align: "center" });
    // RCCM + Id. fiscal côte à côte (7 déc. 2026) — deux identifiants
    // d'entreprise distincts en RDC, affichés ensemble quand renseignés.
    const ligneIdentifiants = [
      fi.fiscalIdNumber ? `Id. fiscal ${fi.fiscalIdNumber}` : null,
      fi.fiscalRccm ? `RCCM ${fi.fiscalRccm}` : null,
    ]
      .filter((v): v is string => Boolean(v))
      .join(" — ");
    if (ligneIdentifiants) doc.text(ligneIdentifiants, { align: "center" });
    if (fi.fiscalAddress) doc.text(fi.fiscalAddress, { align: "center" });
    const ligneRegime = [fi.fiscalJurisdiction, fi.fiscalRegime]
      .filter((v): v is string => Boolean(v))
      .join(" — ");
    if (ligneRegime) doc.text(ligneRegime, { align: "center" });
    // Le taux (s'il est renseigné) est décomposé plus bas, juste avant le
    // total — cette ligne ne reste nécessaire que si la boutique est
    // assujettie sans avoir encore précisé son taux.
    if (fi.fiscalVatRegistered && !fi.fiscalVatRate) doc.text("Assujetti à la TVA", { align: "center" });
  }

  doc.moveDown(0.5);
  doc.fontSize(8).text(`N° ${donnees.number}`, { align: "center" });
  doc.text(
    new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(
      donnees.createdAt,
    ),
    { align: "center" },
  );

  // Bloc client — uniquement si une identité a été saisie/connue (19 nov.
  // 2026). Jamais de placeholder du type "Client inconnu" : simplement
  // absent quand rien n'a été renseigné, comme les autres blocs facultatifs
  // de ce document.
  if (donnees.customerName || donnees.customerPhone) {
    doc.moveDown(0.2);
    doc.font("Helvetica").fontSize(7.5);
    const ligneClient = [donnees.customerName, donnees.customerPhone].filter(Boolean).join(" — ");
    doc.text(`Client : ${ligneClient}`, { align: "center" });
  }

  doc.moveDown(0.5);
  doc
    .moveTo(MARGE, doc.y)
    .lineTo(LARGEUR_TICKET - MARGE, doc.y)
    .stroke();
  doc.moveDown(0.5);

  for (const ligne of donnees.lines) {
    const montantLigne = ligne.quantity * ligne.unitPrice;
    doc.fontSize(8).text(ligne.label);
    doc
      .fontSize(8)
      .text(
        `${ligne.quantity} × ${formaterMontant(ligne.unitPrice, donnees.currency)}`,
        MARGE,
        doc.y,
        { continued: true, width: LARGEUR_TICKET - MARGE * 2 - 60 },
      )
      .text(formaterMontant(montantLigne, donnees.currency), { align: "right" });
    doc.moveDown(0.3);
  }

  doc.moveDown(0.3);
  doc
    .moveTo(MARGE, doc.y)
    .lineTo(LARGEUR_TICKET - MARGE, doc.y)
    .stroke();
  doc.moveDown(0.3);

  // Décomposition HT / TVA / TTC (7 déc. 2026, demande : "insérer une
  // colonne TVA sur les factures pour les boutiques assujetties") — le
  // format thermique de ce document ne permet pas une vraie colonne par
  // ligne d'article (voir LARGEUR_TICKET plus haut), donc la TVA est
  // décomposée ici, sur le total déjà affiché. Les prix vendus restent
  // TTC comme aujourd'hui : ce bloc ne fait jamais varier `totalAmount`,
  // il en affiche seulement la décomposition quand un taux est renseigné.
  const tauxTva = donnees.identiteFiscale?.fiscalVatRegistered ? donnees.identiteFiscale.fiscalVatRate : null;
  if (tauxTva) {
    const montantTTC = donnees.totalAmount;
    const montantHT = montantTTC / (1 + tauxTva / 100);
    const montantTVA = montantTTC - montantHT;
    doc.font("Helvetica").fontSize(8);
    doc
      .text("Total HT", MARGE, doc.y, { continued: true, width: LARGEUR_TICKET - MARGE * 2 - 70 })
      .text(formaterMontant(montantHT, donnees.currency), { align: "right" });
    doc
      .text(`TVA (${tauxTva}%)`, MARGE, doc.y, { continued: true, width: LARGEUR_TICKET - MARGE * 2 - 70 })
      .text(formaterMontant(montantTVA, donnees.currency), { align: "right" });
    doc.moveDown(0.15);
  }

  doc
    .font("Helvetica-Bold")
    .fontSize(10)
    .text(tauxTva ? "TOTAL TTC" : "TOTAL", MARGE, doc.y, { continued: true, width: LARGEUR_TICKET - MARGE * 2 - 70 })
    .text(formaterMontant(donnees.totalAmount, donnees.currency), { align: "right" });

  if (donnees.payments?.length) {
    doc.moveDown(0.4);
    doc.font("Helvetica").fontSize(8);
    for (const paiement of donnees.payments) {
      doc.text(`${paiement.method} : ${formaterMontant(paiement.amount, donnees.currency)}`);
    }
  } else if (donnees.noteReglement) {
    doc.moveDown(0.4);
    doc.font("Helvetica").fontSize(8).text(donnees.noteReglement, { align: "center" });
  }

  if (donnees.watermarkText) {
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#b3261e").text(donnees.watermarkText, { align: "center" });
    doc.fillColor("#000").font("Helvetica");
  }

  if (donnees.shopFooterNote) {
    doc.moveDown(0.5);
    doc.font("Helvetica").fontSize(7.5).text(donnees.shopFooterNote, { align: "center" });
  }

  // Signature électronique de la boutique (7 déc. 2026) — fin du contenu
  // propre à la boutique, juste avant le texte d'homologation et la
  // signature fixe de la plateforme plus bas (jamais mélangées : celle-ci
  // est celle du vendeur, l'autre est celle d'ELEGANZ).
  if (donnees.signatureImage) {
    try {
      doc.moveDown(0.6);
      const largeurSignature = 80;
      doc.image(donnees.signatureImage, (LARGEUR_TICKET - largeurSignature) / 2, undefined, {
        width: largeurSignature,
      });
      if (donnees.signatureLabel) {
        doc.moveDown(0.1);
        doc.font("Helvetica-Oblique").fontSize(7).text(donnees.signatureLabel, { align: "center" });
      }
    } catch {
      // Signature illisible (format non supporté, fichier corrompu...) —
      // jamais bloquant, même principe que le logo plus haut.
    }
  }

  doc.moveDown(0.8);
  doc
    .fontSize(7)
    .fillColor("#555")
    .text(
      donnees.isFiscallyHomologated
        ? "Document fiscal homologué DGI."
        : donnees.normalisationAutoDeclaree
          ? "Présentation normalisée auto-déclarée par la boutique — en attente de connexion à la plateforme DGI, non homologuée."
          : "Document non homologué par la DGI — à conserver pour votre comptabilité interne.",
      { align: "center" },
    );
  doc.fillColor("#000");

  // Signature de la plateforme — fixe, identique sur tous les documents de
  // toutes les boutiques (contrairement à l'identité du vendeur ci-dessus,
  // qui est personnalisable). Prompt du 12 oct. 2026.
  doc.moveDown(0.6);
  doc
    .moveTo(MARGE, doc.y)
    .lineTo(LARGEUR_TICKET - MARGE, doc.y)
    .dash(1, { space: 1 })
    .stroke();
  doc.undash();
  doc.moveDown(0.4);
  doc
    .font("Helvetica-Bold")
    .fontSize(7)
    .fillColor("#555")
    .text("Vendu via ELEGANZ Marketplace", { align: "center" });
  doc
    .font("Helvetica")
    .fontSize(6.5)
    .fillColor("#555")
    .text(
      donnees.platformWebsite || "Mode et luxe choisis chez des boutiques congolaises — eleganz-production.up.railway.app/marketplace",
      { align: "center" },
    );
  // Coordonnées de contact officielles (centre de pilotage → "Paramètres
  // plateforme") — affichées seulement si renseignées par l'admin, jamais de
  // valeur inventée (prompt du 12 oct. 2026, demande n°2).
  const contactsPlateforme = [donnees.platformSupportEmail, donnees.platformSupportPhone]
    .filter((v): v is string => Boolean(v))
    .join("  ·  ");
  if (contactsPlateforme) {
    doc.fontSize(6.5).fillColor("#555").text(contactsPlateforme, { align: "center" });
  }
  doc.fillColor("#000");

  // Code-barres + QR code (19 nov. 2026, demande : "voir la possibilité d'un
  // qr code/code barre"). `y` explicitement `undefined` (3e argument
  // positionnel) plutôt qu'omis : `@types/pdfkit` ne déclare `x`/`y` que sur
  // cette surcharge positionnelle, pas dans `ImageOption` (qui existe
  // pourtant bel et bien à l'exécution — voir pdfkit.js, fonction `image`) ;
  // passer `undefined` satisfait le typage ET laisse pdfkit en mode "flux"
  // (`inDocumentFlow = typeof y !== "number"`), qui avance `doc.y` de la
  // hauteur réellement dessinée — même technique que pour le logo ci-dessus
  // (voir son commentaire) : on ne veut jamais qu'un bloc suivant chevauche
  // visuellement ces images.
  if (donnees.barcode) {
    try {
      doc.moveDown(0.5);
      // Largeur réduite à 55 % de la largeur disponible, centrée (19 nov.
      // 2026, demande : "réduire la taille des codes barres question
      // d'espace") — auparavant toute la largeur du ticket ; pdfkit
      // conserve le ratio largeur/hauteur de l'image source, donc réduire
      // `width` ici réduit aussi sa hauteur imprimée.
      const largeurDisponible = LARGEUR_TICKET - MARGE * 2;
      const largeurCode = Math.round(largeurDisponible * 0.55);
      const xCode = MARGE + (largeurDisponible - largeurCode) / 2;
      doc.image(donnees.barcode, xCode, undefined, { width: largeurCode });
    } catch {
      // Code-barres illisible (buffer corrompu...) — jamais bloquant.
    }
  }
  if (donnees.qrCode) {
    try {
      doc.moveDown(0.3);
      const largeurQr = 72;
      doc.image(donnees.qrCode, (LARGEUR_TICKET - largeurQr) / 2, undefined, { width: largeurQr });
      doc.moveDown(0.15);
      doc
        .font("Helvetica")
        .fontSize(6)
        .fillColor("#555")
        .text("Scannez pour retrouver ce document en ligne", { align: "center" });
      doc.fillColor("#000");
    } catch {
      // QR illisible — jamais bloquant.
    }
  }

  doc.end();
  return doc;
}
