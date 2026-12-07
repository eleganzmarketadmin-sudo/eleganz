import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { PartnersService } from "./partners.service";
import { CreateShopPartnerDto, ResetShopPartnerPasswordDto, UpdateShopPartnerDto } from "./dto/partner.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { ShopMembershipGuard } from "../shops/shop-membership.guard";
import { ShopRoles } from "../shops/roles.decorator";
import { RequiresGestionFeature } from "../shops/gestion-feature.decorator";
import { StaffRole } from "@eleganz/database";

// Partenaires d'affaires (7 déc. 2026, 4ᵉ volet) — "comme l'on crée les
// livreurs", mais réservé à OWNER/MANAGER (contrairement aux livreurs,
// ouverts aussi à SALES_LEAD/STOCK_KEEPER) : accorder des conditions
// commerciales (délai de paiement) à un tiers est un engagement plus
// sensible qu'une simple fiche de contact.
//
// @RequiresGestionFeature("partenaires") (7 déc. 2026, "Ajouter ces nouvelles
// fonctionnalités aux bouquets") gate UNIQUEMENT ce contrôleur (le CRUD côté
// boutique) — jamais PartnerPortalController, pour qu'un partenaire déjà
// actif ne perde jamais l'accès à sa commande/messagerie si la boutique
// change de bouquet par la suite.
@Controller("shops/:shopId/partners")
@UseGuards(JwtAuthGuard, ShopMembershipGuard)
@RequiresGestionFeature("partenaires")
@ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
export class PartnersController {
  constructor(private readonly partners: PartnersService) {}

  @Get()
  list(@Param("shopId") shopId: string) {
    return this.partners.listForShop(shopId);
  }

  @Post()
  create(@Param("shopId") shopId: string, @Body() dto: CreateShopPartnerDto) {
    return this.partners.create(shopId, dto);
  }

  @Patch(":partnerId")
  update(
    @Param("shopId") shopId: string,
    @Param("partnerId") partnerId: string,
    @Body() dto: UpdateShopPartnerDto,
  ) {
    return this.partners.update(shopId, partnerId, dto);
  }

  @Post(":partnerId/reset-password")
  resetPassword(
    @Param("shopId") shopId: string,
    @Param("partnerId") partnerId: string,
    @Body() dto: ResetShopPartnerPasswordDto,
  ) {
    return this.partners.resetPassword(shopId, partnerId, dto);
  }
}
