import { Body, Controller, Get, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { OrdersService } from "./orders.service";
import { CreateOrderDto } from "./dto/create-order.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/jwt-auth.guard";
import { DocumentsService } from "../documents/documents.service";

@Controller("marketplace/orders")
@UseGuards(JwtAuthGuard)
export class BuyerOrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly documentsService: DocumentsService,
  ) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOrderDto) {
    return this.ordersService.createOrder(user.id, dto);
  }

  // Demande de facture proforma (7 déc. 2026, 3ᵉ volet) — même forme de DTO
  // que la création directe ci-dessus, mais sans aucun engagement : voir
  // OrdersService.createProformaRequest.
  @Post("proforma")
  requestProforma(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateOrderDto) {
    return this.ordersService.createProformaRequest(user.id, dto);
  }

  // Confirmation d'une demande de proforma (7 déc. 2026) — transforme la
  // demande en commande réelle, prix recalculés à cet instant précis (voir
  // OrdersService.confirmProformaRequest).
  @Post(":shopOrderId/confirm-proforma")
  confirmProforma(@CurrentUser() user: AuthenticatedUser, @Param("shopOrderId") shopOrderId: string) {
    return this.ordersService.confirmProformaRequest(shopOrderId, user.id);
  }

  @Get("mine")
  mine(@CurrentUser() user: AuthenticatedUser) {
    return this.ordersService.listForBuyer(user.id);
  }

  // PDF provisoire d'une proforma pas encore émise officiellement par la
  // boutique (7 déc. 2026, 4ᵉ volet) — voir
  // DocumentsService.renderProformaProvisoire : marqué "NON VALIDÉ PAR LE
  // VENDEUR", jamais un document réellement émis/numéroté. Authentifié (le
  // service vérifie en plus que shopOrderId appartient bien à user.id) —
  // contrairement au PDF officiel (documents/public/:id/pdf), ce PDF
  // provisoire n'a pas de jeton d'accès stable puisqu'aucun document n'est
  // créé.
  @Get(":shopOrderId/proforma-provisoire/pdf")
  async proformaProvisoire(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopOrderId") shopOrderId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const doc = await this.documentsService.renderProformaProvisoire(shopOrderId, user.id, req.get("host"));
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="proforma-provisoire-${shopOrderId}.pdf"`);
    doc.pipe(res);
  }

  @Post(":shopOrderId/confirm-receipt")
  confirmReceipt(@CurrentUser() user: AuthenticatedUser, @Param("shopOrderId") shopOrderId: string) {
    return this.ordersService.confirmReceipt(shopOrderId, user.id);
  }

  // Annulation côté acheteur (demande du 16 oct. 2026, point 4) — symétrique
  // au bouton d'annulation déjà existant côté boutique dans Gestion.
  @Post(":shopOrderId/cancel")
  cancel(@CurrentUser() user: AuthenticatedUser, @Param("shopOrderId") shopOrderId: string) {
    return this.ordersService.cancelByBuyer(shopOrderId, user.id);
  }
}
