import { Injectable } from "@nestjs/common";
import { createHash } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { UpdateFiscalIdentityDto } from "./dto/update-fiscal-identity.dto";
import { AccountingQueryService } from "./accounting-query.service";
import { BusinessPlanService } from "./business-plan.service";
import { FiscalRuleScope, SecteurActiviteBoutique, StockMovementType } from "@eleganz/database";

export interface DossierCreditBoutiqueBusinessPlan {
  resumeExecutif: string | null;
  descriptionActivite: string | null;
  marcheEtClientele: string | null;
  strategieCroissance: string | null;
  utilisationFonds: string | null;
  risquesMitigation: string | null;
  canvasSegmentsClientele: string | null;
  canvasPropositionValeur: string | null;
  canvasCanaux: string | null;
  canvasRelationsClients: string | null;
  canvasSourcesRevenus: string | null;
  canvasRessourcesClefs: string | null;
  canvasActivitesClefs: string | null;
  canvasPartenairesClefs: string | null;
  canvasStructureCouts: string | null;
  scenarios: {
    id: string;
    label: string;
    montant: number;
    tauxAnnuel: number;
    dureeMois: number;
    objetFinancement: string | null;
    mensualite: number;
  }[];
}

export interface DossierCreditBoutique {
  shopId: string;
  shopName: string;
  boutiqueDepuis: string;
  // Secteur d'activité (18 nov. 2026, chantier "gestion de risque autonome"
  // Phase 2) — info purement déclarative fournie par la boutique elle-même
  // (voir Shop.secteurActivite), jamais vérifiée ni utilisée par ELEGANZ
  // pour quoi que ce soit ; destinée à l'institution qui étudie ce dossier.
  // null = la boutique n'a jamais renseigné ce champ.
  secteurActivite: SecteurActiviteBoutique | null;
  // Documents d'identité (18 nov. 2026, chantier "gestion de risque
  // autonome" Phase 4, volet KYC) — purement déclaratif, voir le
  // commentaire sur ShopIdentityDocument dans schema.prisma. ELEGANZ ne
  // vérifie, n'authentifie ni ne valide jamais ces documents elle-même ;
  // destinés à l'institution pour SA PROPRE vérification réglementaire.
  documentsIdentite: { type: string; fileUrl: string; uploadedAt: string }[];
  identiteFiscale: {
    fiscalLegalName: string | null;
    fiscalIdNumber: string | null;
    fiscalAddress: string | null;
    fiscalRegime: string | null;
  };
  historiqueMensuel: { mois: string; chiffreAffaires: number; charges: number; resultatNet: number }[];
  bilan: { totalActif: number; totalPassif: number; equilibre: boolean };
  // Décomposition fine du bilan et du compte de résultat (16 nov. 2026,
  // ajoutée pour le scoring/l'analyse crédit du portail Institutions —
  // voir DemandeCredit) : contrairement à `bilan` ci-dessus (liste plate,
  // conservée inchangée pour ses autres usages), ces deux blocs regroupent
  // les comptes par rubrique SYSCOHADA (immobilisé/circulant/trésorerie,
  // capitaux propres/dettes financières/circulant) — nécessaire pour
  // calculer un ratio d'endettement ou de liquidité, impossible à partir
  // des seuls totaux `bilan.totalActif/totalPassif`.
  bilanNormalise: {
    actif: {
      immobilise: { code: string; label: string; montant: number }[];
      circulant: { code: string; label: string; montant: number }[];
      tresorerie: { code: string; label: string; montant: number }[];
    };
    passif: {
      capitauxPropres: { code: string; label: string; montant: number }[];
      dettesFinancieres: { code: string; label: string; montant: number }[];
      circulant: { code: string; label: string; montant: number }[];
    };
    totalActif: number;
    totalPassif: number;
    equilibre: boolean;
  };
  compteDeResultat: {
    periode: { from: string; to: string };
    resultatExploitation: number;
    resultatFinancier: number;
    resultatActivitesOrdinaires: number;
    resultatHAO: number;
    resultatNetAvantImpot: number;
  };
  dettesFournisseurs: number;
  creditClientAccorde: number;
  businessPlan: DossierCreditBoutiqueBusinessPlan;
  genereLe: string;
  codeVerification: string;
}

/**
 * Tableau de bord financier boutique (prompt du 13 oct. 2026, §7) —
 * agrège des opérations réelles déjà enregistrées ailleurs (voir
 * docs/ARCHITECTURE_FINANCE.md §4). Chaque chiffre reste une estimation
 * explicitement étiquetée comme telle : ce n'est ni un bilan ni un résultat
 * certifié, juste une lecture consolidée de ce qui existe déjà.
 */
@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingQuery: AccountingQueryService,
    private readonly businessPlan: BusinessPlanService,
  ) {}

  fiscalIdentity(shopId: string) {
    return this.prisma.shop.findUniqueOrThrow({
      where: { id: shopId },
      select: {
        fiscalLegalName: true,
        fiscalLegalForm: true,
        fiscalIdNumber: true,
        fiscalAddress: true,
        fiscalJurisdiction: true,
        fiscalRegime: true,
        fiscalExercice: true,
        fiscalVatRegistered: true,
        fiscalRccm: true,
        fiscalVatRate: true,
      },
    });
  }

  updateFiscalIdentity(shopId: string, dto: UpdateFiscalIdentityDto) {
    return this.prisma.shop.update({ where: { id: shopId }, data: dto });
  }

  async dashboardForShop(shopId: string, from: Date, to: Date) {
    const [posSales, shopOrders, expenses, purchases, supplier, customers, cmvAgg, cmvInconnuCount] = await Promise.all([
      this.prisma.posSale.findMany({
        where: { shopId, createdAt: { gte: from, lt: to }, status: { not: "CANCELLED" } },
        include: { lines: true, payments: true },
      }),
      this.prisma.shopOrder.findMany({
        where: { shopId, createdAt: { gte: from, lt: to } },
        select: { subtotal: true, commissionAmount: true },
      }),
      this.prisma.expense.groupBy({
        by: ["currency"],
        where: { shopId, createdAt: { gte: from, lt: to } },
        _sum: { amount: true },
      }),
      this.prisma.purchase.findMany({
        where: { supplier: { shopId }, createdAt: { gte: from, lt: to } },
        select: { amount: true },
      }),
      this.prisma.supplier.aggregate({ where: { shopId }, _sum: { balanceOwed: true } }),
      this.prisma.shopCustomer.aggregate({ where: { shopId }, _sum: { creditBalance: true } }),
      // CMV réellement comptabilisé (valorisation CUMP des sorties de caisse,
      // chantier SYSCOHADA phase 4b) — remplace l'ancien calcul approximatif
      // à partir de Variant.costPrice (champ manuel séparé, jamais tenu à
      // jour par la comptabilité). `valeur` porte déjà le signe négatif
      // d'une sortie ; la somme sur la période donne directement le CMV
      // (voir packages/database/prisma/schema.prisma, StockMovement).
      this.prisma.stockMovement.aggregate({
        where: { shopId, type: StockMovementType.POS_SALE_OUT, createdAt: { gte: from, lt: to } },
        _sum: { valeur: true },
      }),
      this.prisma.stockMovement.count({
        where: { shopId, type: StockMovementType.POS_SALE_OUT, createdAt: { gte: from, lt: to }, valeur: null },
      }),
    ]);

    // Dotations aux amortissements (681) réellement comptabilisées sur la
    // période — absentes jusqu'ici du tableau de bord, qui ne regardait que
    // Purchase/Expense et jamais le journal. Sans cette ligne, le résultat
    // estimé pouvait afficher un bénéfice le même mois où le compte de
    // résultat affichait une perte (voir docs/PLAN_COMMERCIAL.md, point
    // challengé n°1, confirmé et corrigé le 14 oct. 2026).
    const amortissements = await this.accountingQuery.soldeCompte(FiscalRuleScope.SHOP, shopId, "681", {
      gte: from,
      lt: to,
    });
    // Créance Marketplace (411) réellement comptabilisée, cumulée depuis
    // l'origine jusqu'à `to` — à ne pas confondre avec `creancesClients`
    // ci-dessous, qui mesure autre chose (voir point challengé n°2).
    const creancesMarketplace411 = await this.accountingQuery.soldeCompte(FiscalRuleScope.SHOP, shopId, "411", {
      lt: to,
    });

    const caBoutique = posSales.reduce((sum, s) => sum + Number(s.totalAmount), 0);
    const caMarketplace = shopOrders.reduce((sum, o) => sum + Number(o.subtotal), 0);
    const encaissementsConfirmes = posSales.reduce(
      (sum, s) => sum + s.payments.filter((p) => p.confirmed).reduce((a, p) => a + Number(p.amount), 0),
      0,
    );

    // Marge brute harmonisée avec le CUMP réellement comptabilisé (14 oct.
    // 2026, chantier SYSCOHADA) : auparavant recalculée ligne par ligne à
    // partir de Variant.costPrice (un champ manuel, jamais synchronisé avec
    // les réceptions de stock), ce qui pouvait diverger du CMV réellement
    // posté en comptabilité (compte 603) pour les mêmes ventes. Le CMV de la
    // période vient maintenant exclusivement des StockMovement(POS_SALE_OUT)
    // déjà valorisés au CUMP lors de la vente (voir pos.service.ts). Une
    // vente rapide sans article catalogué (pas de variantId) n'a et n'aura
    // jamais de coût connu : sa présence rend la marge de la période non
    // fiable, comme avant.
    const venteSansVariante = posSales.some((s) => s.lines.some((l) => !l.variantId));
    const margeConnuePourTout = cmvInconnuCount === 0 && !venteSansVariante;
    const cmvPeriode = -(Number(cmvAgg._sum.valeur ?? 0));
    const margeBrute = caBoutique - cmvPeriode;

    const achats = purchases.reduce((sum, p) => sum + Number(p.amount), 0);
    const chargesParDevise = Object.fromEntries(
      expenses.map((e) => [e.currency, Number(e._sum.amount ?? 0)]),
    );
    const totalCharges = expenses.reduce((sum, e) => sum + Number(e._sum.amount ?? 0), 0);

    const commissionMarketplace = shopOrders.reduce((sum, o) => sum + Number(o.commissionAmount), 0);

    const chiffreAffaires = caBoutique + caMarketplace;
    const resultatEstime = chiffreAffaires - achats - totalCharges - amortissements;

    return {
      periode: { from: from.toISOString(), to: to.toISOString() },
      chiffreAffaires: { total: chiffreAffaires, boutique: caBoutique, marketplace: caMarketplace },
      encaissementsConfirmes,
      achats,
      charges: { total: totalCharges, parDevise: chargesParDevise },
      amortissements,
      margeBrute: margeConnuePourTout ? margeBrute : null,
      margeFiable: margeConnuePourTout,
      resultatEstime,
      dettesFournisseurs: Number(supplier._sum.balanceOwed ?? 0),
      // Renommé explicitement : ce champ mesure le crédit accordé aux clients
      // (ShopCustomer.creditBalance, alimenté par les ventes à crédit), pas la
      // créance envers la plateforme Marketplace — voir `creancesMarketplace411`
      // ci-dessous pour celle-ci (point challengé n°2, corrigé le 14 oct. 2026).
      creditClientAccorde: Number(customers._sum.creditBalance ?? 0),
      creancesMarketplace411,
      // Commission marketplace : ShopOrder.commissionAmount est calculé par
      // OrdersService à chaque commande (taux du bouquet Marketplace, sinon
      // PlatformSettings.marketplaceCommissionRateDefault, sinon 0 — avec
      // exonération tant que la boutique est dans sa période
      // marketplaceCommissionFreeMonths depuis Shop.freeTrialStartedAt,
      // 14 nov. 2026). Ce champ reste à 0 pour une boutique sans taux
      // configuré ou encore exonérée, pas parce que le calcul est absent.
      commissionMarketplace,
      statut: {
        resultat: "estimation — non certifié, non audité",
        commission:
          "calculée par commande (taux par bouquet/plateforme, avec exonération configurable) — reste à 0 tant qu'aucun taux n'est fixé ou que la boutique est encore exonérée",
        dettesFournisseurs:
          "solde cumulé, sans historique détaillé des mouvements à cette phase",
        creancesMarketplace411:
          "solde cumulé du compte 411 — ne se solde jamais automatiquement tant qu'aucun reversement réel de fonds par la plateforme n'est modélisé",
      },
    };
  }

  /**
   * Dossier de crédit boutique (demande du 16 oct. 2026, point 1) — même
   * esprit que le "Dossier de financement" d'ELEGANZ Mon assistant
   * (comptable-export.service.ts), mais assemblé à partir des ÉCRITURES
   * COMPTABLES réelles de la boutique (plus fiable qu'une simple
   * déclaration) plutôt que des activités/dépenses déclaratives d'un
   * indépendant. Toujours calculé à la volée, jamais persisté : ce n'est
   * pas un état financier certifié, seulement un dossier préparatoire à
   * joindre à une demande de crédit auprès d'une institution financière.
   *
   * Enrichi le 16 nov. 2026 (bilanNormalise/compteDeResultat) pour le
   * portail Institutions : avant cette date, une institution partenaire ne
   * consultait que le narratif du BusinessPlan (voir
   * InstitutionPortalService.dossier) — jamais les vrais chiffres. Ces deux
   * blocs supplémentaires permettent de calculer des ratios (endettement,
   * liquidité, marge) côté DemandeCredit/scoring, impossible à partir des
   * seuls totaux `bilan.totalActif/totalPassif`.
   */
  async dossierCredit(shopId: string, nombreMois = 6): Promise<DossierCreditBoutique> {
    const moisBornes = Math.min(Math.max(nombreMois, 1), 24);
    const maintenant = new Date();
    // Même fenêtre que celle parcourue mois par mois par evolutionMensuelle
    // ci-dessous (de `-(moisBornes-1)` mois jusqu'à aujourd'hui) — pour que
    // compteDeResultatNormalise porte sur exactement la période déjà
    // affichée dans historiqueMensuel, jamais une fenêtre différente qui
    // induirait en erreur un analyste comparant les deux blocs.
    const debutPeriode = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - (moisBornes - 1), 1));
    const finPeriode = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, 1));

    const [shop, identite, historiqueMensuel, bilan, bilanNormalise, compteDeResultatNormalise, supplier, customers, planAffaires, documents] =
      await Promise.all([
        this.prisma.shop.findUniqueOrThrow({
          where: { id: shopId },
          select: { name: true, createdAt: true, secteurActivite: true },
        }),
        this.fiscalIdentity(shopId),
        this.accountingQuery.evolutionMensuelle(FiscalRuleScope.SHOP, shopId, moisBornes),
        this.accountingQuery.bilan(FiscalRuleScope.SHOP, shopId, maintenant),
        this.accountingQuery.bilanNormalise(FiscalRuleScope.SHOP, shopId, maintenant),
        this.accountingQuery.compteDeResultatNormalise(FiscalRuleScope.SHOP, shopId, debutPeriode, finPeriode),
        this.prisma.supplier.aggregate({ where: { shopId }, _sum: { balanceOwed: true } }),
        this.prisma.shopCustomer.aggregate({ where: { shopId }, _sum: { creditBalance: true } }),
        this.businessPlan.obtenir(FiscalRuleScope.SHOP, shopId),
        this.prisma.shopIdentityDocument.findMany({
          where: { shopId },
          orderBy: { uploadedAt: "desc" },
          select: { type: true, fileUrl: true, uploadedAt: true },
        }),
      ]);

    const genereLe = new Date().toISOString();
    const codeVerification = createHash("sha256")
      .update([shopId, genereLe, JSON.stringify(historiqueMensuel), bilan.totalActif, bilan.totalPassif].join("|"))
      .digest("hex")
      .slice(0, 12)
      .toUpperCase();

    return {
      shopId,
      shopName: shop.name,
      boutiqueDepuis: shop.createdAt.toISOString(),
      secteurActivite: shop.secteurActivite,
      documentsIdentite: documents.map((d) => ({ type: d.type, fileUrl: d.fileUrl, uploadedAt: d.uploadedAt.toISOString() })),
      identiteFiscale: {
        fiscalLegalName: identite.fiscalLegalName,
        fiscalIdNumber: identite.fiscalIdNumber,
        fiscalAddress: identite.fiscalAddress,
        fiscalRegime: identite.fiscalRegime,
      },
      historiqueMensuel,
      bilan: { totalActif: bilan.totalActif, totalPassif: bilan.totalPassif, equilibre: bilan.equilibre },
      bilanNormalise: {
        actif: bilanNormalise.actif,
        passif: bilanNormalise.passif,
        totalActif: bilanNormalise.totalActif,
        totalPassif: bilanNormalise.totalPassif,
        equilibre: bilanNormalise.equilibre,
      },
      compteDeResultat: {
        periode: compteDeResultatNormalise.periode,
        resultatExploitation: compteDeResultatNormalise.exploitation.resultat,
        resultatFinancier: compteDeResultatNormalise.financier.resultat,
        resultatActivitesOrdinaires: compteDeResultatNormalise.resultatActivitesOrdinaires,
        resultatHAO: compteDeResultatNormalise.hao.resultat,
        resultatNetAvantImpot: compteDeResultatNormalise.resultatNetAvantImpot,
      },
      dettesFournisseurs: Number(supplier._sum.balanceOwed ?? 0),
      creditClientAccorde: Number(customers._sum.creditBalance ?? 0),
      businessPlan: {
        resumeExecutif: planAffaires.resumeExecutif,
        descriptionActivite: planAffaires.descriptionActivite,
        marcheEtClientele: planAffaires.marcheEtClientele,
        strategieCroissance: planAffaires.strategieCroissance,
        utilisationFonds: planAffaires.utilisationFonds,
        risquesMitigation: planAffaires.risquesMitigation,
        canvasSegmentsClientele: planAffaires.canvasSegmentsClientele,
        canvasPropositionValeur: planAffaires.canvasPropositionValeur,
        canvasCanaux: planAffaires.canvasCanaux,
        canvasRelationsClients: planAffaires.canvasRelationsClients,
        canvasSourcesRevenus: planAffaires.canvasSourcesRevenus,
        canvasRessourcesClefs: planAffaires.canvasRessourcesClefs,
        canvasActivitesClefs: planAffaires.canvasActivitesClefs,
        canvasPartenairesClefs: planAffaires.canvasPartenairesClefs,
        canvasStructureCouts: planAffaires.canvasStructureCouts,
        scenarios: planAffaires.scenarios,
      },
      genereLe,
      codeVerification,
    };
  }
}
