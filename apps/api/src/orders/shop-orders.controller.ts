import { Body, Controller, Get, Param, Patch, Post, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { OrdersService } from "./orders.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/jwt-auth.guard";
import { ShopMembershipGuard } from "../shops/shop-membership.guard";
import { ShopRoles } from "../shops/roles.decorator";
import { OrderStatus, StaffRole } from "@eleganz/database";
import { construireClasseurExcel } from "../common/xlsx.util";

// Vue vendeur : chaque boutique ne voit que ses propres sous-commandes
// (ShopMembershipGuard empêche l'accès aux commandes d'une autre boutique —
// séparation exigée par le prompt §48).
@Controller("shops/:shopId/orders")
@UseGuards(JwtAuthGuard, ShopMembershipGuard)
export class ShopOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  list(@Param("shopId") shopId: string) {
    return this.ordersService.listForShop(shopId);
  }

  @Get("export")
  async export(@Param("shopId") shopId: string, @Res() res: Response) {
    const commandes = await this.ordersService.listForShop(shopId);
    const lignes = commandes.map((c) => [
      c.id.slice(0, 8),
      c.status,
      Number(c.subtotal),
      c.order.buyer?.fullName ?? "",
      c.order.buyerWhatsapp ?? c.order.buyerPhone ?? "",
      [c.order.deliveryAvenue, c.order.deliveryQuartier, c.order.deliveryCommune].filter(Boolean).join(", "),
      new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(c.createdAt),
    ]);
    const buffer = await construireClasseurExcel(
      "Commandes Marketplace",
      ["N°", "Statut", "Sous-total", "Acheteur", "Contact", "Adresse de livraison", "Date"],
      lignes,
    );
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="mes-commandes-eleganz.xlsx"');
    res.send(buffer);
  }

  // `deliveryCode` n'est exigé que pour la transition vers
  // DELIVERED_DECLARED (voir OrdersService.transitionStatus) — ignoré pour
  // toute autre transition.
  @Patch(":shopOrderId/status")
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.SALES_LEAD, StaffRole.STOCK_KEEPER)
  updateStatus(
    @Param("shopId") shopId: string,
    @Param("shopOrderId") shopOrderId: string,
    @Body("status") status: OrderStatus,
    @Body("deliveryCode") deliveryCode?: string,
  ) {
    return this.ordersService.transitionStatus(shopId, shopOrderId, status, deliveryCode);
  }

  // "Décharger" un article (4 déc. 2026) — mêmes rôles que le changement de
  // statut ci-dessus (updateStatus) : ce geste fait avancer/retirer un
  // article de la commande, ce n'est pas une confirmation financière
  // (réservée à ACCOUNTANT, voir marquerTranchePayee plus bas).
  @Post(":shopOrderId/lines/:lineId/decharger")
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.SALES_LEAD, StaffRole.STOCK_KEEPER)
  dechargerLigne(
    @Param("shopId") shopId: string,
    @Param("shopOrderId") shopOrderId: string,
    @Param("lineId") lineId: string,
    @Body("motif") motif: string,
  ) {
    return this.ordersService.dechargerLigne(shopId, shopOrderId, lineId, motif);
  }

  // Paiement échelonné (26 nov. 2026) — action financière (confirme qu'une
  // somme a été réellement perçue), même trio de rôles que le dépôt de
  // preuve de paiement des factures/Boost (pas STOCK_KEEPER/SALES_LEAD, qui
  // peuvent faire avancer une commande mais pas constater un encaissement).
  @Post(":shopOrderId/echelonnements/:echelonnementId/tranches/:trancheId/marquer-payee")
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.ACCOUNTANT)
  marquerTranchePayee(
    @Param("shopId") shopId: string,
    @Param("shopOrderId") shopOrderId: string,
    @Param("echelonnementId") echelonnementId: string,
    @Param("trancheId") trancheId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.marquerTranchePayee(shopId, shopOrderId, echelonnementId, trancheId, user.id);
  }
}
