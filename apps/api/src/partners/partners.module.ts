import { Module } from "@nestjs/common";
import { ShopsModule } from "../shops/shops.module";
import { PartnersService } from "./partners.service";
import { PartnersController } from "./partners.controller";
import { PartnerPortalController } from "./partner-portal.controller";
import { PartnerMembershipGuard } from "./partner-membership.guard";

// Partenaires d'affaires (7 déc. 2026, 4ᵉ volet) — importe ShopsModule pour
// ShopMembershipGuard/JwtAuthGuard (même nécessité documentée dans
// InstitutionsModule/FinanceModule).
@Module({
  imports: [ShopsModule],
  providers: [PartnersService, PartnerMembershipGuard],
  controllers: [PartnersController, PartnerPortalController],
})
export class PartnersModule {}
