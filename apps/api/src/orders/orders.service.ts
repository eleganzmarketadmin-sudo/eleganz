import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { CreateOrderDto } from "./dto/create-order.dto";
import { DocumentType, NotificationType, OrderStatus, PaymentMethod, Prisma, StockMovementType } from "@eleganz/database";
import { AccountingService } from "../finance/accounting.service";
import { NotificationsService } from "../notifications/notifications.service";
import { prixUnitaireEffectif } from "../common/pricing.util";

// Transitions légales du statut d'une sous-commande (prompt §42). Toute
// transition hors de cette carte est refusée — évite qu'un statut saute une
// étape (ex. CREATED -> DELIVERED_DECLARED directement). Ce circuit suppose
// que le paiement est réglé (mobile money) avant que la boutique n'accepte
// la commande — adapté au paiement au moment de la commande.
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  // Demande de facture proforma (7 déc. 2026) — la seule transition
  // générique possible ici est l'annulation/le refus (boutique ou
  // acheteur) ; le passage à CREATED ne passe JAMAIS par cette carte
  // générique, seulement par confirmProformaRequest ci-dessous (qui fait
  // bien plus qu'un simple changement de statut : décompte de stock,
  // paiement, échéancier).
  PROFORMA_REQUESTED: [OrderStatus.CANCELLED],
  CREATED: [OrderStatus.PAYMENT_PENDING, OrderStatus.CANCELLED],
  PAYMENT_PENDING: [OrderStatus.PAYMENT_CONFIRMED, OrderStatus.CANCELLED],
  PAYMENT_CONFIRMED: [OrderStatus.ACCEPTED, OrderStatus.CANCELLED],
  ACCEPTED: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  PREPARING: [OrderStatus.READY_FOR_PICKUP],
  READY_FOR_PICKUP: [OrderStatus.PICKED_UP],
  PICKED_UP: [OrderStatus.IN_TRANSIT],
  IN_TRANSIT: [OrderStatus.DELIVERED_DECLARED],
  // RECEIVED_CONFIRMED est un événement distinct, déclenché par l'acheteur
  // (confirmReceipt ci-dessous), jamais par cette carte de transitions staff.
  DELIVERED_DECLARED: [OrderStatus.DISPUTED],
  RECEIVED_CONFIRMED: [OrderStatus.CLOSED, OrderStatus.RETURN_REQUESTED],
  RETURN_REQUESTED: [OrderStatus.REFUNDED, OrderStatus.DISPUTED],
  DISPUTED: [OrderStatus.REFUNDED, OrderStatus.RECEIVED_CONFIRMED],
  CLOSED: [],
  CANCELLED: [],
  REFUNDED: [],
};

// Second circuit de suivi, pour les commandes payées en espèces à la
// livraison (demande du 10 nov. 2026, point 2) — le circuit ci-dessus
// oblige à "confirmer le paiement" avant même d'accepter la commande, ce qui
// n'a aucun sens tant que le livreur n'a pas effectivement perçu l'argent.
// Ici PAYMENT_PENDING/PAYMENT_CONFIRMED sont déplacés juste avant
// DELIVERED_DECLARED : la boutique accepte et prépare la commande sans rien
// à confirmer au départ, et confirme la réception de l'argent au moment de
// la livraison (une fois IN_TRANSIT), pas avant.
const ALLOWED_TRANSITIONS_PAIEMENT_LIVRAISON: Record<OrderStatus, OrderStatus[]> = {
  // Même remarque que sur ALLOWED_TRANSITIONS ci-dessus — aucune commande
  // n'a encore de paiement enregistré au stade PROFORMA_REQUESTED, donc ce
  // choix de circuit n'a de toute façon pas d'effet tant qu'elle y reste.
  PROFORMA_REQUESTED: [OrderStatus.CANCELLED],
  CREATED: [OrderStatus.ACCEPTED, OrderStatus.CANCELLED],
  PAYMENT_PENDING: [], // étape inutilisée dans ce circuit
  PAYMENT_CONFIRMED: [OrderStatus.DELIVERED_DECLARED],
  ACCEPTED: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  PREPARING: [OrderStatus.READY_FOR_PICKUP],
  READY_FOR_PICKUP: [OrderStatus.PICKED_UP],
  PICKED_UP: [OrderStatus.IN_TRANSIT],
  IN_TRANSIT: [OrderStatus.PAYMENT_CONFIRMED],
  DELIVERED_DECLARED: [OrderStatus.DISPUTED],
  RECEIVED_CONFIRMED: [OrderStatus.CLOSED, OrderStatus.RETURN_REQUESTED],
  RETURN_REQUESTED: [OrderStatus.REFUNDED, OrderStatus.DISPUTED],
  DISPUTED: [OrderStatus.REFUNDED, OrderStatus.RECEIVED_CONFIRMED],
  CLOSED: [],
  CANCELLED: [],
  REFUNDED: [],
};

// Circuit des partenaires d'affaires (7 déc. 2026, 4ᵉ volet, décision
// verrouillée : "circuit distinct avec conditions propres") — très proche du
// circuit paiement-à-la-livraison ci-dessus (la marchandise part avant que
// le règlement soit bouclé), à une différence près : IN_TRANSIT va
// directement à DELIVERED_DECLARED, sans jamais passer par
// PAYMENT_CONFIRMED — un partenaire ne règle pas en espèces à la remise,
// il est facturé à terme (voir ShopPartner.paymentTermsDays et
// OrderPayment.dueDate). Le code de livraison sécurisé (transitionStatus
// ci-dessus) s'applique EXACTEMENT comme pour tout autre circuit — rien ici
// ne le contourne.
const ALLOWED_TRANSITIONS_PARTENAIRE: Record<OrderStatus, OrderStatus[]> = {
  PROFORMA_REQUESTED: [OrderStatus.CANCELLED],
  CREATED: [OrderStatus.ACCEPTED, OrderStatus.CANCELLED],
  PAYMENT_PENDING: [],
  PAYMENT_CONFIRMED: [],
  ACCEPTED: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  PREPARING: [OrderStatus.READY_FOR_PICKUP],
  READY_FOR_PICKUP: [OrderStatus.PICKED_UP],
  PICKED_UP: [OrderStatus.IN_TRANSIT],
  IN_TRANSIT: [OrderStatus.DELIVERED_DECLARED],
  DELIVERED_DECLARED: [OrderStatus.DISPUTED],
  RECEIVED_CONFIRMED: [OrderStatus.CLOSED, OrderStatus.RETURN_REQUESTED],
  RETURN_REQUESTED: [OrderStatus.REFUNDED, OrderStatus.DISPUTED],
  DISPUTED: [OrderStatus.REFUNDED, OrderStatus.RECEIVED_CONFIRMED],
  CLOSED: [],
  CANCELLED: [],
  REFUNDED: [],
};

/** Choisit le circuit de suivi selon le mode de paiement annoncé par
 * l'acheteur à la commande (voir createOrder ci-dessous) — CASH_ON_DELIVERY
 * suit le second circuit, tout le reste (mobile money) garde le premier.
 *
 * Paiement échelonné (26 nov. 2026) : une sous-commande avec au moins un
 * échéancier suit AUSSI le second circuit — même réutilisation, pas de 3ᵉ
 * circuit créé : l'idée (la marchandise part avant que le règlement soit
 * complètement bouclé) est déjà exactement celle de ce circuit, qu'il
 * s'agisse d'espèces à la livraison ou de tranches étalées dans le temps.
 *
 * Partenaire d'affaires (7 déc. 2026) : vérifié EN PREMIER — un achat par un
 * partenaire actif suit toujours son propre circuit, quel que soit le mode
 * de paiement déclaré ou la présence d'un échéancier. */
function circuitSuivi(
  methodePaiement: PaymentMethod | undefined,
  aDesEchelonnements: boolean,
  estAchatPartenaire = false,
): Record<OrderStatus, OrderStatus[]> {
  if (estAchatPartenaire) return ALLOWED_TRANSITIONS_PARTENAIRE;
  return methodePaiement === PaymentMethod.CASH_ON_DELIVERY || aDesEchelonnements
    ? ALLOWED_TRANSITIONS_PAIEMENT_LIVRAISON
    : ALLOWED_TRANSITIONS;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Commande multivendeurs (prompt §48) : une seule commande client,
   * découpée en sous-commandes par boutique, chaque vendeur ne voyant que la
   * sienne. Le stock est décompté dans la même transaction pour empêcher
   * qu'une vente en caisse concurrente ne vende le même article.
   */
  async createOrder(buyerId: string, dto: CreateOrderDto) {
    const order = await this.prisma.$transaction(async (tx) => {
      // Réglages plateforme lus une seule fois, en tête de transaction —
      // réutilisés à la fois pour la validation d'éligibilité au paiement
      // échelonné ci-dessous et pour le calcul de commission plus bas (qui
      // lisait déjà ce même modèle séparément avant ce chantier ; fusionné
      // ici pour n'avoir qu'une seule lecture de PlatformSettings).
      const platformSettings = await tx.platformSettings.findUnique({
        where: { id: "platform" },
        select: {
          marketplaceCommissionRateDefault: true,
          marketplaceCommissionFreeMonths: true,
          marketplaceCommissionMinAmount: true,
          paiementEchelonneActivePlateforme: true,
        },
      });

      // Paiement échelonné (26 nov. 2026) — chaque ligne garde son
      // `productId` (pour regrouper les lignes échelonnées par article,
      // voir plus bas) et le choix `paiementEchelonne` de l'acheteur pour
      // CETTE ligne (décision du propriétaire : un panier peut mélanger
      // plusieurs articles éligibles, chacun son échéancier — voir le
      // commentaire sur EchelonnementAchat dans schema.prisma).
      const byShop = new Map<
        string,
        { variantId: string; quantity: number; unitPrice: number; productId: string; paiementEchelonne: boolean }[]
      >();

      for (const item of dto.items) {
        const variant = await tx.variant.findUniqueOrThrow({
          where: { id: item.variantId },
          include: { product: true, priceTiers: true },
        });

        if (!variant.product.isPublished) {
          throw new BadRequestException(`Le produit ${variant.product.name} n'est pas publié.`);
        }

        // Refus explicite plutôt qu'un échelonnement silencieusement ignoré
        // — soit l'interrupteur global est coupé (l'admin a pu le
        // désactiver sans toucher à la configuration de chaque boutique),
        // soit CET article précis n'a jamais activé l'option.
        if (item.paiementEchelonne) {
          if (!platformSettings?.paiementEchelonneActivePlateforme) {
            throw new BadRequestException("Le paiement échelonné n'est pas disponible actuellement.");
          }
          if (!variant.product.paiementEchelonneActif) {
            throw new BadRequestException(`Le paiement échelonné n'est pas disponible pour ${variant.product.name}.`);
          }
        }

        // Mise à jour conditionnelle atomique (20 oct. 2026, audit de
        // lancement) — même correctif que PosService.createSale : vérifier
        // puis décrémenter en deux requêtes séparées laissait une fenêtre où
        // une vente caisse concurrente sur le même article pouvait aussi
        // passer la vérification, provoquant une survente.
        const resultat = await tx.variant.updateMany({
          where: { id: item.variantId, stockQty: { gte: item.quantity } },
          data: { stockQty: { decrement: item.quantity } },
        });
        if (resultat.count === 0) {
          throw new BadRequestException(
            `Stock insuffisant pour ${variant.sku} : ${variant.stockQty} disponible(s) (ou vendu entre-temps).`,
          );
        }
        await tx.stockMovement.create({
          data: {
            shopId: variant.product.shopId,
            variantId: item.variantId,
            type: StockMovementType.ONLINE_SALE_RESERVED,
            quantity: -item.quantity,
          },
        });

        // Prix de gros par palier (2 nov. 2026) — le prix facturé n'est
        // jamais celui envoyé par le client (cohérent avec le reste de ce
        // module : `unitPrice` est toujours recalculé côté serveur depuis la
        // base), seulement dérivé de `sellPrice` + des paliers actifs de la
        // variante selon la quantité réellement commandée.
        const prixUnitaire = prixUnitaireEffectif(
          item.quantity,
          Number(variant.sellPrice),
          variant.priceTiers.map((p) => ({ minQuantity: p.minQuantity, unitPrice: Number(p.unitPrice) })),
        );

        const shopItems = byShop.get(variant.product.shopId) ?? [];
        shopItems.push({
          variantId: item.variantId,
          quantity: item.quantity,
          unitPrice: prixUnitaire,
          productId: variant.product.id,
          paiementEchelonne: Boolean(item.paiementEchelonne),
        });
        byShop.set(variant.product.shopId, shopItems);
      }

      const totalAmount = [...byShop.values()]
        .flat()
        .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);

      // Portion échelonnée (voir le commentaire sur EchelonnementAchat.
      // montantCash dans schema.prisma : l'intérêt est réglé via les
      // tranches, jamais via un OrderPayment) — calculée BOUTIQUE PAR
      // BOUTIQUE plus bas (infosPaiementParBoutique), plus globalement ici
      // depuis le 6ᵉ volet du 7 déc. 2026 (chaque sous-commande a désormais
      // son propre OrderPayment).

      // Partenaire d'affaires (7 déc. 2026, décision verrouillée : "circuit
      // distinct avec conditions propres", étendue le même jour, 6ᵉ volet,
      // "diviser automatiquement par boutique") — un achat DIRECT (sans
      // passer par une proforma) bascule sur les conditions commerciales
      // accordées par la boutique plutôt que sur un paiement attendu à la
      // commande/livraison, BOUTIQUE PAR BOUTIQUE : un panier mélangeant une
      // boutique partenaire et une boutique ordinaire (ou deux boutiques
      // partenaires à des conditions différentes) applique désormais les
      // conditions de CHACUNE indépendamment — chaque sous-commande reçoit
      // son propre OrderPayment plus bas, jamais un seul réglage global pour
      // tout le panier comme avant ce chantier.
      const partenariats = await tx.shopPartner.findMany({
        where: { shopId: { in: [...byShop.keys()] }, userId: buyerId, active: true },
        select: { shopId: true, paymentTermsDays: true },
      });
      const delaiParBoutique = new Map(partenariats.map((p) => [p.shopId, p.paymentTermsDays ?? null]));

      // Commission ELEGANZ Market (14 oct. 2026, plan commercial) : taux du
      // bouquet Marketplace de la boutique, sinon le taux par défaut de la
      // plateforme, sinon 0 — jamais une valeur inventée. Calculée une fois
      // ici (pas recalculée a posteriori) pour que le taux facturé soit celui
      // en vigueur au moment de la vente, même si l'admin le change ensuite —
      // même principe que le taux de change (docs/PROJECT_STATUS.md).
      //
      // Exonération (14 nov. 2026, demande : "le paiement bénéficiera des
      // mêmes conditions d'exemption que les boutiques dans Gestion... la
      // durée doit être modifiable également dans le centre de pilotage") :
      // décomptée depuis Shop.freeTrialStartedAt (même date de départ que
      // l'exonération du frais d'ouverture Gestion, posée à la création de
      // chaque boutique — voir ShopsService.create), mais avec sa propre
      // durée indépendante (PlatformSettings.marketplaceCommissionFreeMonths,
      // 6 mois par défaut). Même convention que BillingService.
      // processTrialExpirations pour une boutique sans freeTrialStartedAt
      // (données anciennes/irrégulières) : on ne prend jamais une commission
      // sur une date de départ inconnue, donc la boutique reste exonérée.
      //
      // Paiement échelonné (26 nov. 2026) : la commission reste calculée sur
      // `subtotal` (prix comptant, intérêt exclu) — aucun changement ici,
      // décision du propriétaire de ne pas faire gagner ELEGANZ sur
      // l'intérêt perçu par la boutique.
      const shopIds = [...byShop.keys()];
      const shopsAvecBouquet = await tx.shop.findMany({
        where: { id: { in: shopIds } },
        select: {
          id: true,
          freeTrialStartedAt: true,
          marketplaceBouquet: { select: { commissionRate: true } },
        },
      });
      const moisExoneration = platformSettings?.marketplaceCommissionFreeMonths ?? 0;
      const now = new Date();
      const tauxParBoutique = new Map(
        shopsAvecBouquet.map((s) => {
          if (!s.freeTrialStartedAt) return [s.id, 0];
          const finExoneration = new Date(s.freeTrialStartedAt);
          finExoneration.setMonth(finExoneration.getMonth() + moisExoneration);
          if (now < finExoneration) return [s.id, 0];
          return [
            s.id,
            Number(s.marketplaceBouquet?.commissionRate ?? platformSettings?.marketplaceCommissionRateDefault ?? 0),
          ];
        }),
      );

      // Infos de paiement par boutique (7 déc. 2026, 6ᵉ volet) — calculées en
      // même temps que subtotal/commissionAmount ci-dessous (même boucle sur
      // byShop), mais appliquées APRÈS la création de la commande : il faut
      // l'id réel de chaque ShopOrder (généré par Prisma) pour rattacher
      // l'OrderPayment correspondant via son nouveau `shopOrderId`.
      const infosPaiementParBoutique = new Map<
        string,
        { montantPayeMaintenant: number; estPartenaire: boolean; delaiPaiementJours: number | null }
      >();

      const order = await tx.order.create({
        data: {
          buyerId,
          totalAmount,
          buyerWhatsapp: dto.buyerWhatsapp,
          buyerPhone: dto.buyerPhone,
          deliveryCommune: dto.deliveryCommune,
          deliveryQuartier: dto.deliveryQuartier,
          deliveryAvenue: dto.deliveryAvenue,
          deliveryRepere: dto.deliveryRepere,
          deliveryNote: dto.deliveryNote,
          shopOrders: {
            create: [...byShop.entries()].map(([shopId, items]) => {
              const subtotal = items.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
              const taux = tauxParBoutique.get(shopId) ?? 0;
              // Plancher (14 nov. 2026) : ne relève que la commission
              // réellement due (taux > 0, donc ni exonérée ni désactivée) —
              // voir PlatformSettings.marketplaceCommissionMinAmount. Une
              // boutique à 0 % reste à 0, jamais relevée artificiellement.
              let commissionAmount = Math.round(subtotal * (taux / 100) * 100) / 100;
              if (taux > 0 && platformSettings?.marketplaceCommissionMinAmount != null) {
                commissionAmount = Math.max(commissionAmount, Number(platformSettings.marketplaceCommissionMinAmount));
              }

              // Portion échelonnée propre à CETTE boutique (le reste suit
              // exactement le raisonnement de montantPayeMaintenant plus
              // haut, mais boutique par boutique plutôt que pour tout le
              // panier — nécessaire pour que chaque OrderPayment ne couvre
              // que ce qui reste réellement à régler maintenant pour SA
              // sous-commande).
              const montantEchelonneBoutique = items
                .filter((l) => l.paiementEchelonne)
                .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
              infosPaiementParBoutique.set(shopId, {
                montantPayeMaintenant: subtotal - montantEchelonneBoutique,
                estPartenaire: delaiParBoutique.has(shopId),
                delaiPaiementJours: delaiParBoutique.get(shopId) ?? null,
              });

              return {
                shopId,
                subtotal,
                commissionAmount,
                lines: {
                  create: items.map((it) => ({
                    variantId: it.variantId,
                    quantity: it.quantity,
                    unitPrice: it.unitPrice,
                  })),
                },
              };
            }),
          },
        },
        include: { shopOrders: { include: { lines: true } } },
      });

      // Point de départ de l'historique de statut (demande du 12 oct. 2026,
      // point 4) — sans cet événement CREATED, le délai d'acceptation d'une
      // boutique ne pourrait jamais être calculé pour cette commande.
      await tx.orderStatusEvent.createMany({
        data: order.shopOrders.map((so) => ({ shopOrderId: so.id, status: OrderStatus.CREATED })),
      });

      // OrderPayment — UN PAR SOUS-COMMANDE (7 déc. 2026, 6ᵉ volet) : chaque
      // boutique applique désormais ses propres conditions (crédit partenaire
      // ou paiement classique), jamais un seul réglage pour toute la commande
      // comme avant ce chantier. Intention de paiement (demande du 10 nov.
      // 2026, point 4) — simple enregistrement informatif (`confirmed:
      // false`, aucune passerelle branchée) : voir le commentaire sur
      // CreateOrderDto.paymentMethod. Paiement échelonné (26 nov. 2026) : ne
      // couvre que la portion non échelonnée de CETTE boutique — omis
      // entièrement quand elle est nulle (sous-commande intégralement
      // échelonnée).
      const paiementsACreer = order.shopOrders
        .map((so) => {
          const info = infosPaiementParBoutique.get(so.shopId);
          if (!info || info.montantPayeMaintenant <= 0) return null;
          return info.estPartenaire
            ? {
                orderId: order.id,
                shopOrderId: so.id,
                method: PaymentMethod.PARTNER_CREDIT,
                provider: "partenaire_conditions_commerciales",
                amount: info.montantPayeMaintenant,
                confirmed: false,
                dueDate:
                  info.delaiPaiementJours != null
                    ? new Date(Date.now() + info.delaiPaiementJours * 24 * 60 * 60 * 1000)
                    : null,
              }
            : {
                orderId: order.id,
                shopOrderId: so.id,
                method: dto.paymentMethod === "MOBILE_MONEY" ? PaymentMethod.MOBILE_MONEY : PaymentMethod.CASH_ON_DELIVERY,
                provider: dto.paymentMethod === "MOBILE_MONEY" ? "mobile_money_a_la_livraison" : "cash_on_delivery",
                amount: info.montantPayeMaintenant,
                confirmed: false,
              };
        })
        .filter((p): p is NonNullable<typeof p> => p !== null);
      if (paiementsACreer.length > 0) {
        await tx.orderPayment.createMany({ data: paiementsACreer });
      }

      // Paiement échelonné (26 nov. 2026) — un échéancier par (boutique,
      // article éligible marqué par l'acheteur), fait APRÈS la création des
      // OrderLine ci-dessus pour pouvoir les y rattacher (`echelonnementId`).
      // Les variantes d'un même produit fusionnent dans UN SEUL échéancier
      // (voir le commentaire sur EchelonnementAchat dans schema.prisma).
      for (const shopOrder of order.shopOrders) {
        const itemsBoutique = byShop.get(shopOrder.shopId) ?? [];
        const parProduit = new Map<string, typeof itemsBoutique>();
        for (const it of itemsBoutique) {
          if (!it.paiementEchelonne) continue;
          const liste = parProduit.get(it.productId) ?? [];
          liste.push(it);
          parProduit.set(it.productId, liste);
        }

        for (const [productId, lignesEchelonnees] of parProduit) {
          const produit = await tx.product.findUniqueOrThrow({
            where: { id: productId },
            select: { paiementEchelonneNombreTranches: true, paiementEchelonneTauxInteretPct: true },
          });
          // Secours défensif (ne devrait jamais arriver : l'éligibilité est
          // déjà vérifiée plus haut, et CatalogService.updateProduct exige
          // ces deux champs dès que l'option est active) — mieux vaut un
          // échéancier à 1 tranche sans intérêt qu'un plantage en pleine
          // transaction de commande.
          const nombreTranches = produit.paiementEchelonneNombreTranches ?? 1;
          const tauxInteretPct = Number(produit.paiementEchelonneTauxInteretPct ?? 0);
          const montantCash = lignesEchelonnees.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
          const montantTotal = Math.round(montantCash * (1 + tauxInteretPct / 100) * 100) / 100;

          const echelonnement = await tx.echelonnementAchat.create({
            data: {
              shopOrderId: shopOrder.id,
              productId,
              nombreTranches,
              tauxInteretPct,
              montantCash,
              montantTotal,
            },
          });

          // Répartition égale entre les tranches, la DERNIÈRE absorbant
          // l'écart d'arrondi — même soin que `commissionAmount` plus haut.
          const montantParTranche = Math.round((montantTotal / nombreTranches) * 100) / 100;
          const dateCommande = new Date();
          let cumul = 0;
          for (let numero = 1; numero <= nombreTranches; numero++) {
            const estDerniere = numero === nombreTranches;
            const montant = estDerniere ? Math.round((montantTotal - cumul) * 100) / 100 : montantParTranche;
            cumul += montant;
            // Tranche 1 = date de la commande (due immédiatement, en
            // parallèle de la portion "normale" qui suit son propre circuit
            // de livraison) ; tranche k (k>=2) = +(k-1) mois.
            const dateEcheance = new Date(dateCommande);
            dateEcheance.setMonth(dateEcheance.getMonth() + (numero - 1));
            await tx.echelonnementTranche.create({
              data: { echelonnementId: echelonnement.id, numero, montant, dateEcheance },
            });
          }

          await tx.orderLine.updateMany({
            where: { shopOrderId: shopOrder.id, variantId: { in: lignesEchelonnees.map((l) => l.variantId) } },
            data: { echelonnementId: echelonnement.id },
          });
        }
      }

      return order;
    });

    // Notification "commande reçue" (demande UX du 15 oct. 2026, point 7) —
    // chaque boutique concernée par la commande (son propriétaire + son
    // équipe active) est notifiée, sans bloquer la réponse à l'acheteur si
    // la notification échoue.
    this.notifierBoutiquesCommandeRecue(order.shopOrders.map((so) => so.shopId)).catch((err) => {
      this.logger.error(`Notification "commande reçue" échouée pour la commande ${order.id}`, err);
    });

    return order;
  }

  private async notifierBoutiquesCommandeRecue(shopIds: string[]) {
    const uniqueShopIds = [...new Set(shopIds)];
    const shops = await this.prisma.shop.findMany({
      where: { id: { in: uniqueShopIds } },
      select: {
        id: true,
        name: true,
        ownerId: true,
        staff: { where: { active: true }, select: { userId: true } },
      },
    });
    for (const shop of shops) {
      const destinataires = [shop.ownerId, ...shop.staff.map((s) => s.userId)];
      await this.notifications.notifierUtilisateurs(destinataires, {
        type: NotificationType.COMMANDE_RECUE,
        title: "Nouvelle commande reçue",
        body: `${shop.name} a reçu une nouvelle commande.`,
        link: "/commandes",
      });
    }
  }

  listForBuyer(buyerId: string) {
    return this.prisma.order.findMany({
      where: { buyerId },
      include: {
        // Mode de paiement annoncé à la commande (10 nov. 2026, point 2) —
        // l'écran en a besoin pour savoir quel circuit de suivi afficher
        // (paiement au moment de la commande vs paiement à la livraison),
        // seulement `method` : jamais le détail interne de l'OrderPayment.
        // `dueDate` ajouté le 7 déc. 2026 (partenaires d'affaires) — pour
        // qu'un partenaire voie son échéance de règlement (PARTNER_CREDIT),
        // toujours `null` pour les autres méthodes. `shopOrderId` ajouté le
        // même jour (6ᵉ volet, multi-boutiques) — une commande peut
        // désormais porter PLUSIEURS paiements (un par sous-commande,
        // conditions propres à chacune) : le front doit pouvoir associer
        // chaque paiement à SA sous-commande plutôt que de prendre le
        // premier de la liste au hasard.
        payments: { select: { method: true, dueDate: true, shopOrderId: true } },
        shopOrders: {
          include: {
            // Demande de facture proforma (7 déc. 2026) — `priceTiers` (prix
            // courant inclus via `include` par défaut sur variant, voir le
            // reste du projet) permet à l'écran de comparer, pour une ligne
            // encore PROFORMA_REQUESTED, le prix figé à la demande
            // (`unitPrice`) au prix RÉELLEMENT en vigueur maintenant — avant
            // que confirmProformaRequest ne le recalcule pour de vrai à la
            // confirmation (demande explicite du propriétaire : l'acheteur
            // "doit voir le changement").
            lines: {
              include: { variant: { include: { product: { select: { id: true, name: true } }, priceTiers: true } } },
            },
            // L'acheteur voit seulement à qui sa commande est confiée pour
            // la livraison (prompt du 13 oct. 2026, point 3) — aucune autre
            // information sur le livreur (téléphone, véhicule...).
            driver: { select: { user: { select: { fullName: true } } } },
            // Paiement échelonné (26 nov. 2026) — échéanciers en cours,
            // lecture seule pour l'acheteur (il ne peut pas marquer une
            // tranche payée lui-même, seule la boutique le peut).
            echelonnements: {
              include: {
                product: { select: { name: true } },
                tranches: { orderBy: { numero: "asc" } },
              },
            },
            // Document PROFORMA déjà émis OFFICIELLEMENT par la boutique
            // (7 déc. 2026, 4ᵉ volet) — dès qu'il existe, le front propose le
            // PDF officiel (lien public documents/public/:id/pdf, stable et
            // signé par la boutique) plutôt que le PDF provisoire "non
            // validé" (DocumentsService.renderProformaProvisoire). `take: 1`
            // + tri décroissant : un seul document PROFORMA par sous-
            // commande en pratique (voir envoyerProformaWhatsapp, qui n'en
            // génère jamais deux pour la même demande), mais au cas où,
            // seul le plus récent compte.
            documents: {
              where: { type: DocumentType.PROFORMA },
              select: { id: true, createdAt: true },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  listForShop(shopId: string) {
    return this.prisma.shopOrder.findMany({
      where: { shopId },
      include: {
        lines: { include: { variant: { include: { product: { select: { name: true } } } } } },
        // Le vendeur garde la main sur l'affectation et doit voir qui est
        // affecté pour pouvoir en changer (prompt du 13 oct. 2026, point 1).
        driver: { select: { id: true, user: { select: { fullName: true } } } },
        // Paiement échelonné (26 nov. 2026) — la boutique a besoin du détail
        // complet (montants/dates/statut) pour marquer les tranches reçues.
        echelonnements: {
          include: {
            product: { select: { name: true } },
            tranches: { orderBy: { numero: "asc" } },
          },
        },
        // Livreur propre à la boutique (13 oct. 2026, remplace le réseau
        // plateforme pour les nouvelles affectations) — voir ShopDriver.
        shopDriver: { select: { id: true, fullName: true, phone: true } },
        // Paiement de CETTE sous-commande (7 déc. 2026, multi-boutiques) —
        // relation DIRECTE (ShopOrder.payments), jamais `order.payments` :
        // une commande peut désormais mélanger plusieurs boutiques, chacune
        // avec son propre OrderPayment, et `order.payments` sans filtre
        // exposerait à CETTE boutique le détail du paiement d'une AUTRE
        // boutique partageant la même commande — une vraie fuite entre
        // boutiques. La relation directe reste automatiquement corrélée à
        // CETTE sous-commande précise (jamais besoin d'un `where` explicite).
        payments: { select: { method: true, confirmed: true, dueDate: true } },
        order: {
          select: {
            id: true,
            buyerId: true,
            createdAt: true,
            buyer: { select: { fullName: true, phone: true } },
            buyerWhatsapp: true,
            buyerPhone: true,
            deliveryCommune: true,
            deliveryQuartier: true,
            deliveryAvenue: true,
            deliveryRepere: true,
            deliveryNote: true,
            // Commentaire à la demande de proforma (7 déc. 2026, 4ᵉ volet) —
            // voir Order.proformaComment.
            proformaComment: true,
            // Repli pour une commande antérieure au champ ShopOrder.payments
            // ci-dessus (7 déc. 2026) : SON unique OrderPayment restait
            // rattaché à l'Order entier (`shopOrderId: null`), jamais à une
            // boutique précise — ce filtre statique (`null` littéral, pas
            // une valeur à corréler) ne peut jamais renvoyer le paiement
            // d'une autre boutique, par construction (seules les anciennes
            // commandes À UNE SEULE boutique ont un paiement à `null` ici).
            payments: { where: { shopOrderId: null }, select: { method: true, confirmed: true, dueDate: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Preuve de livraison par code à usage unique (18 oct. 2026, audit
   * "preuve de livraison simulée/placeholder" — avant ce correctif,
   * `proofCode` était accepté par l'API mais jamais stocké ni vérifié).
   * Généré au passage à IN_TRANSIT (donné à l'acheteur par notification et
   * via /marketplace/orders/mine), exigé en `deliveryCode` pour faire
   * passer la sous-commande à DELIVERED_DECLARED, puis remis à null pour ne
   * jamais pouvoir être réutilisé. 4 chiffres : assez pour dissuader une
   * déclaration de livraison sans l'accord de l'acheteur, pas un secret
   * cryptographique — l'acheteur le communique de vive voix au livreur.
   */
  async transitionStatus(shopId: string, shopOrderId: string, newStatus: OrderStatus, deliveryCode?: string) {
    // 21 oct. 2026 (audit sécurité) : IDOR corrigé — avant ce correctif,
    // `findUniqueOrThrow` ne filtrait que sur `shopOrderId`, donc un employé
    // de la boutique A (passant le `ShopMembershipGuard` sur SA propre
    // boutique) pouvait transitionner la sous-commande d'une boutique B en
    // devinant/énumérant son UUID. `findFirstOrThrow` avec `shopId` force
    // l'appartenance réelle à la boutique de l'URL.
    const shopOrder = await this.prisma.shopOrder.findFirstOrThrow({
      where: { id: shopOrderId, shopId },
      include: {
        lines: true,
        order: { include: { payments: { select: { method: true, shopOrderId: true } } } },
        shop: { select: { name: true } },
        // Paiement échelonné (26 nov. 2026) — juste l'id suffit à
        // circuitSuivi (il ne compte que la présence d'au moins un
        // échéancier, voir son commentaire).
        echelonnements: { select: { id: true } },
      },
    });
    // Partenaire d'affaires (7 déc. 2026) — un achat passé par un partenaire
    // actif de CETTE boutique suit son propre circuit (voir circuitSuivi),
    // quel que soit le mode de paiement enregistré.
    const partenariat = shopOrder.order?.buyerId
      ? await this.prisma.shopPartner.findFirst({
          where: { shopId, userId: shopOrder.order.buyerId, active: true },
          select: { id: true },
        })
      : null;
    // Multi-boutiques (7 déc. 2026, 6ᵉ volet) — une commande peut désormais
    // porter PLUSIEURS OrderPayment (un par sous-commande) : on ne prend
    // jamais `payments[0]` au hasard, seulement CELUI de cette sous-commande
    // précise (son `shopOrderId`), avec un repli sur un éventuel paiement
    // encore rattaché à l'Order entier (`shopOrderId: null`) pour les
    // commandes créées avant ce champ, qui n'avaient qu'un seul paiement
    // pour toute la commande.
    const paiementBoutique =
      shopOrder.order.payments.find((p) => p.shopOrderId === shopOrderId) ??
      shopOrder.order.payments.find((p) => p.shopOrderId === null) ??
      null;
    const allowed =
      circuitSuivi(paiementBoutique?.method, shopOrder.echelonnements.length > 0, !!partenariat)[
        shopOrder.status
      ] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestException(`Transition ${shopOrder.status} → ${newStatus} non autorisée.`);
    }

    if (newStatus === OrderStatus.DELIVERED_DECLARED) {
      if (!shopOrder.deliveryCode) {
        // Commande antérieure à la mise en service de ce câblage (voir
        // l'historique Git de ce fichier), ou IN_TRANSIT jamais traversé
        // normalement — jamais bloquant pour ne pas empêcher une livraison
        // réelle à cause d'un trou de données historique.
        this.logger.warn(`Sous-commande ${shopOrderId} déclarée livrée sans code de livraison généré au préalable.`);
      } else if (!deliveryCode || deliveryCode.trim() !== shopOrder.deliveryCode) {
        throw new BadRequestException(
          "Code de livraison incorrect ou manquant — demandez-le à l'acheteur avant de déclarer la livraison.",
        );
      }
    }

    // Typé explicitement en Prisma.PrismaPromise<any>[] (plutôt que laissé à
    // l'inférence) car des opérations de types différents (variant.update,
    // stockMovement.create) y sont ajoutées plus bas selon le cas — sans
    // cette annotation, le tableau serait figé au type des deux premiers
    // éléments et le push suivant échouerait à la compilation.
    const operations: Prisma.PrismaPromise<any>[] = [
      this.prisma.shopOrder.update({
        where: { id: shopOrderId },
        data: {
          status: newStatus,
          // Généré à l'entrée en transit, consommé (remis à null) une fois
          // la livraison déclarée — jamais régénéré après coup pour ne pas
          // invalider un code déjà communiqué à l'acheteur.
          ...(newStatus === OrderStatus.IN_TRANSIT
            ? { deliveryCode: String(Math.floor(1000 + Math.random() * 9000)) }
            : {}),
          ...(newStatus === OrderStatus.DELIVERED_DECLARED ? { deliveryCode: null } : {}),
        },
      }),
      this.prisma.orderStatusEvent.create({ data: { shopOrderId, status: newStatus } }),
    ];

    // Jusqu'ici PAYMENT_CONFIRMED n'était qu'une étiquette de suivi — le
    // champ OrderPayment.confirmed restait à `false` pour toujours, même une
    // fois ce statut atteint. Corrigé en même temps que l'ajout du second
    // circuit (10 nov. 2026, point 2), où cette étape porte justement la
    // confirmation réelle de l'argent perçu à la livraison.
    if (newStatus === OrderStatus.PAYMENT_CONFIRMED) {
      // Multi-boutiques (7 déc. 2026, 6ᵉ volet) — ne confirme QUE le paiement
      // de CETTE sous-commande (`shopOrderId` exact, ou repli `null` pour une
      // commande antérieure à ce champ), jamais tous les OrderPayment de
      // l'Order : une commande mélangeant plusieurs boutiques ne doit pas
      // voir le paiement d'une boutique confirmer, par effet de bord, celui
      // d'une autre boutique de la même commande.
      operations.push(
        this.prisma.orderPayment.updateMany({
          where: {
            orderId: shopOrder.orderId,
            OR: [{ shopOrderId }, { shopOrderId: null }],
          },
          data: { confirmed: true },
        }),
      );
    }

    // Annulation (demande du 16 oct. 2026, point 4) — le stock avait été
    // décompté dès la création de la commande (ONLINE_SALE_RESERVED), qu'elle
    // soit annulée par la boutique ou par l'acheteur ; sans restitution ici,
    // l'article resterait indisponible à la vente alors qu'aucune commande
    // réelle ne le retient plus.
    //
    // Correctif audit du 16 oct. 2026 : un remboursement (REFUNDED) décompte
    // le même stock qu'une annulation — l'article revient réellement au
    // vendeur — mais ne restituait rien jusqu'ici, laissant l'article
    // indisponible à la vente alors qu'il n'a jamais quitté la boutique
    // (ou y est revenu). Même restitution que CANCELLED.
    if (newStatus === OrderStatus.CANCELLED || newStatus === OrderStatus.REFUNDED) {
      for (const line of shopOrder.lines) {
        operations.push(
          this.prisma.variant.update({
            where: { id: line.variantId },
            data: { stockQty: { increment: line.quantity } },
          }),
        );
        operations.push(
          this.prisma.stockMovement.create({
            data: {
              shopId: shopOrder.shopId,
              variantId: line.variantId,
              type: StockMovementType.RETURN_IN,
              quantity: line.quantity,
            },
          }),
        );
      }
    }

    const [updated] = await this.prisma.$transaction(operations);

    // Correctif audit du 16 oct. 2026 : jusqu'ici, seule la boutique était
    // notifiée (notifierBoutiquesCommandeRecue, à la création) — l'acheteur
    // n'apprenait jamais qu'une boutique avait fait avancer sa commande
    // (acceptée, en préparation, en route, livrée, annulée, remboursée...)
    // autrement qu'en revenant manuellement sur /marketplace/commandes.
    const ETAPES_NOTIFIEES_ACHETEUR = new Set<OrderStatus>([
      OrderStatus.ACCEPTED,
      OrderStatus.PREPARING,
      OrderStatus.PICKED_UP,
      OrderStatus.IN_TRANSIT,
      OrderStatus.DELIVERED_DECLARED,
      OrderStatus.CANCELLED,
      OrderStatus.REFUNDED,
    ]);
    if (ETAPES_NOTIFIEES_ACHETEUR.has(newStatus) && shopOrder.order?.buyerId) {
      const LIBELLES: Partial<Record<OrderStatus, string>> = {
        [OrderStatus.ACCEPTED]: "a accepté votre commande",
        [OrderStatus.PREPARING]: "prépare votre commande",
        [OrderStatus.PICKED_UP]: "a confié votre commande au livreur",
        [OrderStatus.IN_TRANSIT]: "— votre commande est en route",
        [OrderStatus.DELIVERED_DECLARED]: "a déclaré votre commande livrée — confirmez la réception dès qu'elle vous parvient",
        [OrderStatus.CANCELLED]: "a annulé votre commande",
        [OrderStatus.REFUNDED]: "— votre commande a été remboursée",
      };
      // Code de livraison ajouté au message IN_TRANSIT (voir le commentaire
      // de transitionStatus ci-dessus) : c'est le seul canal par lequel
      // l'acheteur l'apprend en dehors de /marketplace/orders/mine.
      const suffixeCode =
        newStatus === OrderStatus.IN_TRANSIT && updated.deliveryCode
          ? ` Code de livraison à donner au livreur à la remise : ${updated.deliveryCode}.`
          : "";
      // Étapes de livraison proprement dites (PICKED_UP/IN_TRANSIT/
      // DELIVERED_DECLARED) reclassées sous LIVRAISON_ETAPE_MISE_A_JOUR le
      // 20 nov. 2026 (réouverture du réseau livreur) — les autres étapes de
      // la commande (acceptée, en préparation, annulée, remboursée) restent
      // AUTRE, ce ne sont pas des étapes de livraison.
      const ETAPES_LIVRAISON = new Set<OrderStatus>([
        OrderStatus.PICKED_UP,
        OrderStatus.IN_TRANSIT,
        OrderStatus.DELIVERED_DECLARED,
      ]);
      await this.notifications.notifierUtilisateurs([shopOrder.order.buyerId], {
        type: ETAPES_LIVRAISON.has(newStatus) ? NotificationType.LIVRAISON_ETAPE_MISE_A_JOUR : NotificationType.AUTRE,
        title: `Commande ${shopOrder.shop.name}`,
        body: `${shopOrder.shop.name} ${LIBELLES[newStatus]}.${suffixeCode}`,
        link: "/marketplace/commandes",
      });
    }

    return updated;
  }

  // Statuts où la commande n'est pas encore partie en livraison — seule
  // fenêtre où "décharger" un article a du sens (voir dechargerLigne
  // ci-dessous) : au-delà, l'article est déjà physiquement avec le livreur,
  // ce cas relève du litige (signalerLitige), pas d'un simple retrait.
  private readonly STATUTS_DECHARGE_AUTORISEE: OrderStatus[] = [
    OrderStatus.CREATED,
    OrderStatus.PAYMENT_PENDING,
    OrderStatus.PAYMENT_CONFIRMED,
    OrderStatus.ACCEPTED,
    OrderStatus.PREPARING,
    OrderStatus.READY_FOR_PICKUP,
  ];

  /**
   * "Décharger" un article d'une commande reçue (4 déc. 2026, demande : "on
   * doit avoir la possibilité de décharger un article ou un produit avec une
   * motivation ou motif explicatif retourné à l'acheteur") — la boutique ne
   * peut plus honorer CET article précis (rupture de stock découverte après
   * la commande, erreur de référencement...) ; contrairement à
   * `transitionStatus(..., CANCELLED)` qui annule toute la sous-commande, le
   * reste des lignes suit son cours normalement.
   *
   * Restitue le stock de CET article (même geste que l'annulation complète
   * ci-dessus) et réduit le sous-total / la commission de la sous-commande à
   * due proportion — jamais recalculée avec un nouveau taux (voir le
   * commentaire sur commissionAmount dans createOrder : le taux facturé
   * reste celui en vigueur à l'achat, seule l'assiette change ici). Cette
   * réduction du sous-total est ce qui compte réellement pour la
   * comptabilisation (AccountingService.postShopOrderReceived lit
   * `shopOrder.subtotal` au moment de la réception confirmée, bien après la
   * fenêtre de déchargement) : sans elle, la boutique serait facturée une
   * commission — et verrait un revenu comptabilisé — sur un article qu'elle
   * n'a en réalité jamais vendu.
   *
   * `Order.totalAmount`/`OrderPayment.amount` ne sont volontairement PAS
   * touchés ici, par cohérence avec CANCELLED/REFUNDED ci-dessus qui ne les
   * ajustent pas non plus : ce sont des enregistrements historiques de
   * l'engagement initial, jamais réécrits a posteriori. La différence entre
   * acheteur et boutique pour un article retiré se règle à l'amiable au
   * moment de la livraison (même réalité que l'absence de passerelle de
   * paiement partout ailleurs dans ce module).
   */
  async dechargerLigne(shopId: string, shopOrderId: string, lineId: string, motif: string) {
    const motifNettoye = motif?.trim();
    if (!motifNettoye) {
      throw new BadRequestException("Un motif est requis pour décharger un article.");
    }

    // Même précaution IDOR que transitionStatus (21 oct. 2026) :
    // `findFirstOrThrow` avec `shopId` force l'appartenance réelle à la
    // boutique de l'URL, pas seulement l'existence de la sous-commande.
    const shopOrder = await this.prisma.shopOrder.findFirstOrThrow({
      where: { id: shopOrderId, shopId },
      include: {
        lines: { include: { variant: { include: { product: { select: { name: true } } } } } },
        order: { select: { buyerId: true } },
        shop: { select: { name: true } },
      },
    });

    if (!this.STATUTS_DECHARGE_AUTORISEE.includes(shopOrder.status)) {
      throw new BadRequestException(
        "Un article ne peut plus être déchargé une fois la commande partie en livraison — ouvrez un litige si besoin.",
      );
    }

    const ligne = shopOrder.lines.find((l) => l.id === lineId);
    if (!ligne) {
      throw new NotFoundException("Article introuvable pour cette commande.");
    }
    if (ligne.dechargeAt) {
      throw new BadRequestException("Cet article a déjà été déchargé.");
    }
    if (ligne.echelonnementId) {
      throw new BadRequestException(
        "Cet article fait partie d'un paiement échelonné : contactez l'administration ELEGANZ pour le retirer de la commande.",
      );
    }
    const lignesRestantes = shopOrder.lines.filter((l) => l.id !== lineId && !l.dechargeAt);
    if (lignesRestantes.length === 0) {
      throw new BadRequestException(
        "Impossible de décharger le dernier article restant de la commande — annulez plutôt la commande entière.",
      );
    }

    const montantLigne = ligne.quantity * Number(ligne.unitPrice);
    const ancienSousTotal = Number(shopOrder.subtotal);
    const nouveauSousTotal = Math.max(0, Math.round((ancienSousTotal - montantLigne) * 100) / 100);
    // Taux EFFECTIF d'origine (commission/sous-total avant retrait), jamais
    // un nouveau taux — voir le commentaire ci-dessus. Il incorpore déjà
    // implicitement un éventuel plancher (marketplaceCommissionMinAmount).
    const ancienneCommission = Number(shopOrder.commissionAmount);
    const nouvelleCommission =
      ancienSousTotal > 0
        ? Math.round(ancienneCommission * (nouveauSousTotal / ancienSousTotal) * 100) / 100
        : 0;

    await this.prisma.$transaction([
      this.prisma.orderLine.update({
        where: { id: lineId },
        data: { dechargeAt: new Date(), dechargeMotif: motifNettoye },
      }),
      this.prisma.shopOrder.update({
        where: { id: shopOrderId },
        data: { subtotal: nouveauSousTotal, commissionAmount: nouvelleCommission },
      }),
      this.prisma.variant.update({
        where: { id: ligne.variantId },
        data: { stockQty: { increment: ligne.quantity } },
      }),
      this.prisma.stockMovement.create({
        data: {
          shopId,
          variantId: ligne.variantId,
          type: StockMovementType.RETURN_IN,
          quantity: ligne.quantity,
        },
      }),
    ]);

    if (shopOrder.order?.buyerId) {
      await this.notifications
        .notifierUtilisateurs([shopOrder.order.buyerId], {
          type: NotificationType.AUTRE,
          title: `Commande ${shopOrder.shop.name}`,
          body: `${shopOrder.shop.name} a retiré "${ligne.variant.product.name}" de votre commande. Motif : ${motifNettoye}`,
          link: "/marketplace/commandes",
        })
        .catch((err) => {
          this.logger.error(`Notification de déchargement d'article échouée pour ${shopOrderId}`, err);
        });
    }

    return this.prisma.shopOrder.findUniqueOrThrow({
      where: { id: shopOrderId },
      include: { lines: true },
    });
  }

  /**
   * Annulation côté acheteur (demande du 16 oct. 2026, point 4) — jusqu'ici
   * seule la boutique pouvait annuler depuis Gestion ; l'acheteur n'avait
   * aucun moyen d'annuler sa propre commande. Mêmes règles de transition que
   * côté boutique (ALLOWED_TRANSITIONS), donc impossible une fois la
   * préparation commencée (PREPARING et au-delà) — à ce stade, seule la
   * boutique peut encore agir.
   */
  async cancelByBuyer(shopOrderId: string, buyerId: string) {
    const shopOrder = await this.prisma.shopOrder.findUniqueOrThrow({
      where: { id: shopOrderId },
      include: { order: true },
    });
    if (shopOrder.order.buyerId !== buyerId) {
      throw new ForbiddenException("Cette commande ne vous appartient pas.");
    }
    // `shopOrder.shopId` vient de l'enregistrement déjà chargé ci-dessus et
    // dont la propriété par `buyerId` vient d'être vérifiée — pas d'IDOR
    // possible ici, juste la forme exigée par transitionStatus.
    return this.transitionStatus(shopOrder.shopId, shopOrderId, OrderStatus.CANCELLED);
  }

  /**
   * Confirmation de réception par l'acheteur — un événement distinct de la
   * déclaration de livraison par le livreur (prompt §46). L'absence de
   * réponse ne doit jamais devenir automatiquement une preuve de réception :
   * ce endpoint n'est JAMAIS appelé automatiquement, seulement par l'acheteur.
   */
  async confirmReceipt(shopOrderId: string, buyerId: string) {
    const shopOrder = await this.prisma.shopOrder.findUniqueOrThrow({
      where: { id: shopOrderId },
      include: { order: true },
    });
    if (shopOrder.order.buyerId !== buyerId) {
      throw new ForbiddenException("Cette commande ne vous appartient pas.");
    }
    if (shopOrder.status !== OrderStatus.DELIVERED_DECLARED) {
      throw new BadRequestException("Cette commande n'a pas encore été déclarée livrée par le livreur.");
    }
    const [updated] = await this.prisma.$transaction([
      this.prisma.shopOrder.update({
        where: { id: shopOrderId },
        data: { status: OrderStatus.RECEIVED_CONFIRMED },
      }),
      this.prisma.orderStatusEvent.create({
        data: { shopOrderId, status: OrderStatus.RECEIVED_CONFIRMED },
      }),
    ]);

    // Comptabilisée une seule fois, à la réception confirmée (voir
    // docs/ARCHITECTURE_FINANCE.md §8bis.3) — gardée par l'unicité
    // [scope, shopId, sourceType, sourceId] côté AccountingService, donc un
    // retour en arrière puis une nouvelle confirmation ne duplique rien.
    await this.accounting.postShopOrderReceived(updated, shopOrder.order.currency).catch((err) => {
      this.logger.error(`ACCOUNTING_POSTING_FAILED comptabilisation de la commande ${shopOrderId} échouée`, err);
    });

    return updated;
  }

  /**
   * Paiement échelonné (26 nov. 2026) — marque une tranche comme reçue par
   * la boutique. Volontairement un simple geste (pas de preuve de paiement
   * à déposer) : les commandes Marketplace n'ont jamais eu ce mécanisme
   * (voir le commentaire sur EchelonnementTranche dans schema.prisma),
   * c'est la même confirmation manuelle que `transitionStatus` pratique
   * déjà pour le reste d'une commande. `findFirstOrThrow` avec la chaîne
   * complète (tranche -> échéancier -> sous-commande -> shopId) empêche
   * qu'une boutique marque payée la tranche d'une autre boutique en
   * devinant/énumérant un id (même précaution IDOR que transitionStatus).
   */
  async marquerTranchePayee(shopId: string, shopOrderId: string, echelonnementId: string, trancheId: string, userId: string) {
    const tranche = await this.prisma.echelonnementTranche.findFirstOrThrow({
      where: {
        id: trancheId,
        echelonnementId,
        echelonnement: { shopOrderId, shopOrder: { shopId } },
      },
    });
    if (tranche.statut === "PAYEE") {
      return tranche;
    }
    return this.prisma.echelonnementTranche.update({
      where: { id: tranche.id },
      data: { statut: "PAYEE", paidAt: new Date(), markedPaidByUserId: userId },
    });
  }

  // -------------------------------------------------------------------------
  // Demande de facture proforma (7 déc. 2026, 3ᵉ volet du prompt) — l'acheteur
  // demande un devis depuis son panier (createProformaRequest) AVANT tout
  // engagement : aucun stock décompté, aucun paiement enregistré, à la
  // différence de createOrder ci-dessus. La boutique répond en envoyant le
  // document PROFORMA par WhatsApp (réutilise tel quel
  // DocumentsService.generateForShopOrder, type PROFORMA, déjà dans
  // NON_HOMOLOGATED_TYPES — aucun endpoint dédié nécessaire côté documents).
  // L'acheteur confirme ensuite (confirmProformaRequest) : à CET instant
  // seulement, les prix sont recalculés depuis le catalogue courant (jamais
  // ceux figés à la demande — "si il y a changement de prix ... les nouveaux
  // prix seront appliqués au moment de la confirmation", demande explicite du
  // propriétaire), le stock est réellement décompté, et le paiement/
  // échéancier éventuel sont mis en place — exactement comme createOrder,
  // mais différé jusqu'à cet instant.
  // -------------------------------------------------------------------------

  /**
   * Résout le panier en lignes par boutique avec le prix UNITAIRE
   * COURAMMENT en vigueur (prix de gros par palier inclus) — aucun effet de
   * bord (ni décompte de stock, ni vérification de disponibilité) : une
   * demande de proforma n'est qu'un devis, elle ne réserve rien. Réutilisée
   * par createProformaRequest ci-dessous ET par confirmProformaRequest (qui
   * s'en ressert ligne par ligne pour comparer l'ancien prix figé au
   * nouveau prix courant) — jamais par createOrder, qui a son propre code
   * (avec décompte de stock inclus) laissé intact.
   */
  private async resoudreLignesParBoutique(
    tx: Prisma.TransactionClient,
    items: { variantId: string; quantity: number; paiementEchelonne?: boolean }[],
    paiementEchelonneActivePlateforme: boolean,
  ) {
    const byShop = new Map<
      string,
      { variantId: string; quantity: number; unitPrice: number; productId: string; paiementEchelonneDemande: boolean }[]
    >();
    for (const item of items) {
      const variant = await tx.variant.findUniqueOrThrow({
        where: { id: item.variantId },
        include: { product: true, priceTiers: true },
      });
      if (!variant.product.isPublished) {
        throw new BadRequestException(`Le produit ${variant.product.name} n'est pas publié.`);
      }
      if (item.paiementEchelonne) {
        if (!paiementEchelonneActivePlateforme) {
          throw new BadRequestException("Le paiement échelonné n'est pas disponible actuellement.");
        }
        if (!variant.product.paiementEchelonneActif) {
          throw new BadRequestException(`Le paiement échelonné n'est pas disponible pour ${variant.product.name}.`);
        }
      }
      const prixUnitaire = prixUnitaireEffectif(
        item.quantity,
        Number(variant.sellPrice),
        variant.priceTiers.map((p) => ({ minQuantity: p.minQuantity, unitPrice: Number(p.unitPrice) })),
      );
      const shopItems = byShop.get(variant.product.shopId) ?? [];
      shopItems.push({
        variantId: item.variantId,
        quantity: item.quantity,
        unitPrice: prixUnitaire,
        productId: variant.product.id,
        paiementEchelonneDemande: Boolean(item.paiementEchelonne),
      });
      byShop.set(variant.product.shopId, shopItems);
    }
    return byShop;
  }

  /**
   * Taux de commission ELEGANZ Market actuellement en vigueur pour chaque
   * boutique (bouquet Marketplace, exonération des 6 premiers mois, repli
   * sur le taux par défaut de la plateforme) — même calcul que createOrder,
   * extrait ici pour être réutilisé TEL QUEL à la fois à la demande de
   * proforma (valeur purement indicative, affichée sur le devis) et à sa
   * confirmation (où elle devient la commission réellement due — recalculée
   * à cet instant, jamais celle figée à la demande, par le même principe
   * que les prix).
   */
  private async resoudreCommissionParBoutique(
    tx: Prisma.TransactionClient,
    shopIds: string[],
    platformSettings: {
      marketplaceCommissionRateDefault: Prisma.Decimal | number | null;
      marketplaceCommissionFreeMonths: number | null;
    } | null,
  ): Promise<Map<string, number>> {
    const shopsAvecBouquet = await tx.shop.findMany({
      where: { id: { in: shopIds } },
      select: { id: true, freeTrialStartedAt: true, marketplaceBouquet: { select: { commissionRate: true } } },
    });
    const moisExoneration = platformSettings?.marketplaceCommissionFreeMonths ?? 0;
    const now = new Date();
    return new Map(
      shopsAvecBouquet.map((s) => {
        if (!s.freeTrialStartedAt) return [s.id, 0];
        const finExoneration = new Date(s.freeTrialStartedAt);
        finExoneration.setMonth(finExoneration.getMonth() + moisExoneration);
        if (now < finExoneration) return [s.id, 0];
        return [
          s.id,
          Number(s.marketplaceBouquet?.commissionRate ?? platformSettings?.marketplaceCommissionRateDefault ?? 0),
        ];
      }),
    );
  }

  /**
   * Demande de facture proforma (point 3 du prompt, 7 déc. 2026) — créée
   * depuis le panier/checkout Marketplace, AVANT tout engagement : même
   * forme de DTO que createOrder (CreateOrderDto), mais sans décompte de
   * stock, sans OrderPayment, sans échéancier — juste un Order/ShopOrder(s)/
   * OrderLine(s) au statut PROFORMA_REQUESTED, prix et commission indicatifs
   * (recalculés pour de vrai à la confirmation, voir confirmProformaRequest).
   */
  async createProformaRequest(buyerId: string, dto: CreateOrderDto) {
    const order = await this.prisma.$transaction(async (tx) => {
      const platformSettings = await tx.platformSettings.findUnique({
        where: { id: "platform" },
        select: {
          marketplaceCommissionRateDefault: true,
          marketplaceCommissionFreeMonths: true,
          marketplaceCommissionMinAmount: true,
          paiementEchelonneActivePlateforme: true,
        },
      });

      const byShop = await this.resoudreLignesParBoutique(
        tx,
        dto.items,
        Boolean(platformSettings?.paiementEchelonneActivePlateforme),
      );
      const shopIds = [...byShop.keys()];
      const tauxParBoutique = await this.resoudreCommissionParBoutique(tx, shopIds, platformSettings);

      const order = await tx.order.create({
        data: {
          buyerId,
          totalAmount: [...byShop.values()].flat().reduce((sum, l) => sum + l.quantity * l.unitPrice, 0),
          buyerWhatsapp: dto.buyerWhatsapp,
          buyerPhone: dto.buyerPhone,
          deliveryCommune: dto.deliveryCommune,
          deliveryQuartier: dto.deliveryQuartier,
          deliveryAvenue: dto.deliveryAvenue,
          deliveryRepere: dto.deliveryRepere,
          deliveryNote: dto.deliveryNote,
          // Intention de paiement (voir le commentaire sur
          // Order.paymentMethodIntent) — jamais un OrderPayment réel tant
          // que la proforma n'est pas confirmée.
          paymentMethodIntent: dto.paymentMethod ?? null,
          // Commentaire à la demande (7 déc. 2026, 4ᵉ volet) — voir le
          // commentaire sur Order.proformaComment.
          proformaComment: dto.proformaComment ?? null,
          shopOrders: {
            create: [...byShop.entries()].map(([shopId, items]) => {
              const subtotal = items.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
              const taux = tauxParBoutique.get(shopId) ?? 0;
              let commissionAmount = Math.round(subtotal * (taux / 100) * 100) / 100;
              if (taux > 0 && platformSettings?.marketplaceCommissionMinAmount != null) {
                commissionAmount = Math.max(commissionAmount, Number(platformSettings.marketplaceCommissionMinAmount));
              }
              return {
                shopId,
                status: OrderStatus.PROFORMA_REQUESTED,
                subtotal,
                commissionAmount,
                lines: {
                  create: items.map((it) => ({
                    variantId: it.variantId,
                    quantity: it.quantity,
                    unitPrice: it.unitPrice,
                    paiementEchelonneDemande: it.paiementEchelonneDemande,
                  })),
                },
              };
            }),
          },
        },
        include: { shopOrders: { include: { lines: true } } },
      });

      await tx.orderStatusEvent.createMany({
        data: order.shopOrders.map((so) => ({ shopOrderId: so.id, status: OrderStatus.PROFORMA_REQUESTED })),
      });

      return order;
    });

    this.notifierBoutiquesProformaDemandee(order.shopOrders.map((so) => so.shopId)).catch((err) => {
      this.logger.error(`Notification "proforma demandée" échouée pour la commande ${order.id}`, err);
    });

    return order;
  }

  private async notifierBoutiquesProformaDemandee(shopIds: string[]) {
    const uniqueShopIds = [...new Set(shopIds)];
    const shops = await this.prisma.shop.findMany({
      where: { id: { in: uniqueShopIds } },
      select: {
        id: true,
        name: true,
        ownerId: true,
        staff: { where: { active: true }, select: { userId: true } },
      },
    });
    for (const shop of shops) {
      const destinataires = [shop.ownerId, ...shop.staff.map((s) => s.userId)];
      await this.notifications.notifierUtilisateurs(destinataires, {
        type: NotificationType.PROFORMA_DEMANDEE,
        title: "Demande de facture proforma",
        body: `${shop.name} a reçu une demande de facture proforma — envoyez-la par WhatsApp depuis Commandes.`,
        link: "/commandes",
      });
    }
  }

  /**
   * Confirmation par l'acheteur d'une demande de facture proforma (point 3
   * du prompt, 7 déc. 2026) — transforme la simple demande (ni stock
   * réservé, ni paiement enregistré) en commande réelle à livrer. Les prix
   * ET la commission sont TOUJOURS recalculés depuis l'état actuel du
   * catalogue à CET instant précis (jamais ceux figés à la demande —
   * demande explicite du propriétaire : "si il y a changement de prix ...
   * les nouveaux prix seront appliqués au moment de la confirmation"), le
   * stock est décompté pour de vrai (même garde atomique que createOrder —
   * la proforma n'ayant jamais réservé ce stock, la confirmation peut échouer
   * si entre-temps l'article s'est vendu ailleurs), et le paiement/
   * échéancier sont mis en place exactement comme createOrder l'aurait fait
   * à la création si la commande avait été directe.
   */
  async confirmProformaRequest(shopOrderId: string, buyerId: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const shopOrder = await tx.shopOrder.findUniqueOrThrow({
        where: { id: shopOrderId },
        include: { order: true, lines: true },
      });
      if (shopOrder.order.buyerId !== buyerId) {
        throw new ForbiddenException("Cette commande ne vous appartient pas.");
      }
      if (shopOrder.status !== OrderStatus.PROFORMA_REQUESTED) {
        throw new BadRequestException("Cette demande de facture proforma n'est plus en attente de confirmation.");
      }

      const platformSettings = await tx.platformSettings.findUnique({
        where: { id: "platform" },
        select: {
          marketplaceCommissionRateDefault: true,
          marketplaceCommissionFreeMonths: true,
          marketplaceCommissionMinAmount: true,
          paiementEchelonneActivePlateforme: true,
        },
      });

      // Prix ET disponibilité recalculés MAINTENANT (voir le commentaire de
      // la méthode) — chaque ligne redevient une vérification + un décompte
      // atomique de stock, exactement comme createOrder, puisque la
      // proforma n'a jamais réservé ce stock.
      const lignesAJour: {
        id: string;
        variantId: string;
        quantity: number;
        unitPrice: number;
        productId: string;
        paiementEchelonneDemande: boolean;
      }[] = [];
      for (const ligne of shopOrder.lines) {
        const variant = await tx.variant.findUniqueOrThrow({
          where: { id: ligne.variantId },
          include: { product: true, priceTiers: true },
        });
        if (!variant.product.isPublished) {
          throw new BadRequestException(`Le produit ${variant.product.name} n'est plus disponible à la vente.`);
        }
        const resultat = await tx.variant.updateMany({
          where: { id: ligne.variantId, stockQty: { gte: ligne.quantity } },
          data: { stockQty: { decrement: ligne.quantity } },
        });
        if (resultat.count === 0) {
          throw new BadRequestException(
            `Stock insuffisant pour confirmer "${variant.product.name}" : ${variant.stockQty} disponible(s).`,
          );
        }
        await tx.stockMovement.create({
          data: {
            shopId: variant.product.shopId,
            variantId: ligne.variantId,
            type: StockMovementType.ONLINE_SALE_RESERVED,
            quantity: -ligne.quantity,
          },
        });

        const prixUnitaire = prixUnitaireEffectif(
          ligne.quantity,
          Number(variant.sellPrice),
          variant.priceTiers.map((p) => ({ minQuantity: p.minQuantity, unitPrice: Number(p.unitPrice) })),
        );
        // L'option échelonnée a pu être désactivée (plateforme ou produit)
        // entre la demande et la confirmation — la ligne redevient alors
        // simplement payable normalement, jamais un blocage de toute la
        // confirmation pour autant (cohérent avec le reste du module : on
        // ne fait jamais échouer une commande entière à cause d'un
        // réglage qui a changé entre-temps, voir le secours défensif de
        // createOrder plus haut).
        const paiementEchelonneDemande =
          ligne.paiementEchelonneDemande &&
          Boolean(platformSettings?.paiementEchelonneActivePlateforme) &&
          variant.product.paiementEchelonneActif;

        await tx.orderLine.update({ where: { id: ligne.id }, data: { unitPrice: prixUnitaire } });
        lignesAJour.push({
          id: ligne.id,
          variantId: ligne.variantId,
          quantity: ligne.quantity,
          unitPrice: prixUnitaire,
          productId: variant.product.id,
          paiementEchelonneDemande,
        });
      }

      const nouveauSousTotal = lignesAJour.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
      const montantEchelonneTotal = lignesAJour
        .filter((l) => l.paiementEchelonneDemande)
        .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
      const montantPayeMaintenant = nouveauSousTotal - montantEchelonneTotal;

      // Partenaire d'affaires (7 déc. 2026) — même bascule que createOrder
      // ci-dessus : une proforma confirmée par un partenaire actif de CETTE
      // boutique applique ses conditions commerciales (délai de paiement)
      // plutôt qu'un paiement attendu à la commande/livraison.
      const partenariat = await tx.shopPartner.findFirst({
        where: { shopId: shopOrder.shopId, userId: buyerId, active: true },
        select: { paymentTermsDays: true },
      });
      const estAchatPartenaire = !!partenariat;
      const delaiPaiementJours = partenariat?.paymentTermsDays ?? null;

      // Commission recalculée au taux ACTUELLEMENT en vigueur — même
      // raisonnement que pour les prix ci-dessus.
      const tauxParBoutique = await this.resoudreCommissionParBoutique(tx, [shopOrder.shopId], platformSettings);
      const taux = tauxParBoutique.get(shopOrder.shopId) ?? 0;
      let commissionAmount = Math.round(nouveauSousTotal * (taux / 100) * 100) / 100;
      if (taux > 0 && platformSettings?.marketplaceCommissionMinAmount != null) {
        commissionAmount = Math.max(commissionAmount, Number(platformSettings.marketplaceCommissionMinAmount));
      }

      const shopOrderMisAJour = await tx.shopOrder.update({
        where: { id: shopOrderId },
        data: { status: OrderStatus.CREATED, subtotal: nouveauSousTotal, commissionAmount },
      });
      await tx.orderStatusEvent.create({ data: { shopOrderId, status: OrderStatus.CREATED } });

      // Paiement (voir le commentaire sur Order.paymentMethodIntent) —
      // construit maintenant depuis l'intention enregistrée à la demande,
      // jamais créé plus tôt. Omis entièrement quand il ne reste rien à
      // payer maintenant (panier intégralement échelonné), même convention
      // que createOrder.
      if (montantPayeMaintenant > 0) {
        await tx.orderPayment.create({
          data: estAchatPartenaire
            ? {
                orderId: shopOrder.orderId,
                shopOrderId,
                method: PaymentMethod.PARTNER_CREDIT,
                provider: "partenaire_conditions_commerciales",
                amount: montantPayeMaintenant,
                confirmed: false,
                dueDate:
                  delaiPaiementJours != null
                    ? new Date(Date.now() + delaiPaiementJours * 24 * 60 * 60 * 1000)
                    : null,
              }
            : {
                orderId: shopOrder.orderId,
                shopOrderId,
                method:
                  shopOrder.order.paymentMethodIntent === "MOBILE_MONEY"
                    ? PaymentMethod.MOBILE_MONEY
                    : PaymentMethod.CASH_ON_DELIVERY,
                provider:
                  shopOrder.order.paymentMethodIntent === "MOBILE_MONEY"
                    ? "mobile_money_a_la_livraison"
                    : "cash_on_delivery",
                amount: montantPayeMaintenant,
                confirmed: false,
              },
        });
      }

      // Échéancier(s) — même logique que createOrder, fusionnée par produit
      // (voir le commentaire sur EchelonnementAchat dans schema.prisma).
      const parProduit = new Map<string, typeof lignesAJour>();
      for (const l of lignesAJour) {
        if (!l.paiementEchelonneDemande) continue;
        const liste = parProduit.get(l.productId) ?? [];
        liste.push(l);
        parProduit.set(l.productId, liste);
      }
      for (const [productId, lignesEchelonnees] of parProduit) {
        const produit = await tx.product.findUniqueOrThrow({
          where: { id: productId },
          select: { paiementEchelonneNombreTranches: true, paiementEchelonneTauxInteretPct: true },
        });
        const nombreTranches = produit.paiementEchelonneNombreTranches ?? 1;
        const tauxInteretPct = Number(produit.paiementEchelonneTauxInteretPct ?? 0);
        const montantCash = lignesEchelonnees.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
        const montantTotal = Math.round(montantCash * (1 + tauxInteretPct / 100) * 100) / 100;

        const echelonnement = await tx.echelonnementAchat.create({
          data: { shopOrderId, productId, nombreTranches, tauxInteretPct, montantCash, montantTotal },
        });

        const montantParTranche = Math.round((montantTotal / nombreTranches) * 100) / 100;
        const dateCommande = new Date();
        let cumul = 0;
        for (let numero = 1; numero <= nombreTranches; numero++) {
          const estDerniere = numero === nombreTranches;
          const montant = estDerniere ? Math.round((montantTotal - cumul) * 100) / 100 : montantParTranche;
          cumul += montant;
          const dateEcheance = new Date(dateCommande);
          dateEcheance.setMonth(dateEcheance.getMonth() + (numero - 1));
          await tx.echelonnementTranche.create({
            data: { echelonnementId: echelonnement.id, numero, montant, dateEcheance },
          });
        }

        await tx.orderLine.updateMany({
          where: { shopOrderId, variantId: { in: lignesEchelonnees.map((l) => l.variantId) } },
          data: { echelonnementId: echelonnement.id },
        });
      }

      return shopOrderMisAJour;
    });

    // Notification à la boutique (hors transaction, comme partout ailleurs
    // dans ce module) — réutilise notifierBoutiquesCommandeRecue : la
    // proforma vient littéralement de devenir une commande à préparer.
    this.notifierBoutiquesCommandeRecue([updated.shopId]).catch((err) => {
      this.logger.error(`Notification "commande reçue" (ex-proforma) échouée pour ${shopOrderId}`, err);
    });

    return updated;
  }
}
