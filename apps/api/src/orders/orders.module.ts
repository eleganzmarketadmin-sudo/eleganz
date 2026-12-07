import { Module } from "@nestjs/common";
import { OrdersService } from "./orders.service";
import { BuyerOrdersController } from "./buyer-orders.controller";
import { ShopOrdersController } from "./shop-orders.controller";
import { ShopsModule } from "../shops/shops.module";
import { FinanceModule } from "../finance/finance.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { DocumentsModule } from "../documents/documents.module";

// DocumentsModule (7 déc. 2026, 4ᵉ volet) — BuyerOrdersController s'en sert
// pour le PDF provisoire de proforma (DocumentsService.
// renderProformaProvisoire) ; aucune boucle d'import ici, DocumentsModule ne
// dépend jamais d'OrdersModule.
@Module({
  imports: [ShopsModule, FinanceModule, NotificationsModule, DocumentsModule],
  providers: [OrdersService],
  controllers: [BuyerOrdersController, ShopOrdersController],
  exports: [OrdersService],
})
export class OrdersModule {}
