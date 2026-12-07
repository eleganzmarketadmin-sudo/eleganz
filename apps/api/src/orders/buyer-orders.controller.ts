import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { OrdersService } from "./orders.service";
import { CreateOrderDto } from "./dto/create-order.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/jwt-auth.guard";

@Controller("marketplace/orders")
@UseGuards(JwtAuthGuard)
export class BuyerOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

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
