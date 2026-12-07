import { Module } from "@nestjs/common";
import { ShopsModule } from "../shops/shops.module";
import { PartnersService } from "./partners.service";
import { PartnersController } from "./partners.controller";
import { PartnerPortalController } from "./partner-portal.controller";

// Partenaires d'affaires (7 déc. 2026, 4ᵉ volet) — importe ShopsModule pour
// ShopMembershipGuard/JwtAuthGuard (même nécessité documentée dans
// InstitutionsModule/FinanceModule).
//
// PartnerMembershipGuard/@CurrentPartnerShopId (7 déc. 2026 initial) n'ont
// jamais été branchés sur une route réelle, et supposaient qu'un compte
// n'était jamais partenaire que d'UNE boutique (ShopPartner.userId @unique)
// — incompatible avec le multi-boutiques du 6ᵉ volet du même jour.
// Supprimés plutôt que réparés : le reste du parcours partenaire
// (catalogue/commande/commandes/panier/messagerie) résout déjà "quelle
// boutique" explicitement depuis le shopSlug choisi par le front (voir
// PartenaireShell.tsx), jamais depuis un guard implicite.
@Module({
  imports: [ShopsModule],
  providers: [PartnersService],
  controllers: [PartnersController, PartnerPortalController],
})
export class PartnersModule {}
