import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ShopsService } from "./shops.service";
import { CreateShopDto } from "./dto/create-shop.dto";
import { InviteStaffDto } from "./dto/invite-staff.dto";
import { UpdateStaffDto } from "./dto/update-staff.dto";
import { UpdateInvoiceSettingsDto } from "./dto/update-invoice-settings.dto";
import { UpdateShopDescriptionDto } from "./dto/update-shop-description.dto";
import { UpdateShopSecteurActiviteDto } from "./dto/update-shop-secteur.dto";
import { CreerUploadDocumentIdentiteDto, SoumettreDocumentIdentiteDto } from "./dto/identity-document.dto";
import { RequestLogoUploadDto } from "./dto/request-logo-upload.dto";
import { CreateShopDriverDto, UpdateShopDriverDto } from "./dto/shop-driver.dto";
import { AddDeliveryZoneDto } from "./dto/add-delivery-zone.dto";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { ShopMembershipGuard } from "./shop-membership.guard";
import { ShopRoles } from "./roles.decorator";
import { StaffRole } from "@eleganz/database";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/jwt-auth.guard";

@Controller("shops")
@UseGuards(JwtAuthGuard)
export class ShopsController {
  constructor(private readonly shopsService: ShopsService) {}

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateShopDto) {
    // Le propriétaire est TOUJOURS l'utilisateur authentifié, jamais un id du corps de la requête.
    return this.shopsService.create(user.id, dto);
  }

  @Get("mine")
  findMine(@CurrentUser() user: AuthenticatedUser) {
    return this.shopsService.findMine(user.id);
  }

  @Post(":shopId/publish")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  publish(@Param("shopId") shopId: string, @Body("productIds") productIds: string[]) {
    return this.shopsService.publishSelection(shopId, productIds);
  }

  @Post(":shopId/unpublish")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  unpublish(@Param("shopId") shopId: string, @Body("productIds") productIds: string[]) {
    return this.shopsService.unpublishSelection(shopId, productIds);
  }

  @Get(":shopId")
  @UseGuards(ShopMembershipGuard)
  findOne(@Param("shopId") shopId: string) {
    return this.shopsService.findOne(shopId);
  }

  // Fermeture en libre-service (18 oct. 2026) — réservée au propriétaire
  // (jamais un gérant ni un autre membre d'équipe), bloquée tant qu'il
  // reste une facture ELEGANZ impayée (voir ShopsService.fermerBoutique).
  @Post(":shopId/close")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER)
  close(@Param("shopId") shopId: string) {
    return this.shopsService.fermerBoutique(shopId);
  }

  @Patch(":shopId/invoice-settings")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  updateInvoiceSettings(@Param("shopId") shopId: string, @Body() dto: UpdateInvoiceSettingsDto) {
    return this.shopsService.updateInvoiceSettings(shopId, dto);
  }

  // Description publique de la boutique (14 nov. 2026) — affichée sur la
  // page propre de la boutique côté Marketplace, distincte de
  // updateInvoiceSettings (identité sur les documents imprimés).
  @Patch(":shopId/description")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  updateDescription(@Param("shopId") shopId: string, @Body() dto: UpdateShopDescriptionDto) {
    return this.shopsService.updateDescription(shopId, dto);
  }

  // Secteur d'activité (18 nov. 2026) — purement informatif pour les
  // institutions financières partenaires, distinct de updateDescription
  // (visibilité Marketplace) et updateInvoiceSettings (documents imprimés).
  @Patch(":shopId/secteur-activite")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  updateSecteurActivite(@Param("shopId") shopId: string, @Body() dto: UpdateShopSecteurActiviteDto) {
    return this.shopsService.updateSecteurActivite(shopId, dto);
  }

  // Documents d'identité (18 nov. 2026, chantier "gestion de risque
  // autonome" Phase 4, volet KYC) — même pattern en deux temps que les
  // preuves de paiement de facturation (BillingController).
  @Post(":shopId/identity-documents/upload-url")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  creerUploadDocumentIdentite(@Param("shopId") shopId: string, @Body() dto: CreerUploadDocumentIdentiteDto) {
    return this.shopsService.creerUrlUploadDocumentIdentite(shopId, dto.contentType);
  }

  @Post(":shopId/identity-documents")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  soumettreDocumentIdentite(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Body() dto: SoumettreDocumentIdentiteDto,
  ) {
    return this.shopsService.soumettreDocumentIdentite(shopId, user.id, dto);
  }

  @Get(":shopId/identity-documents")
  @UseGuards(ShopMembershipGuard)
  listerDocumentsIdentite(@Param("shopId") shopId: string) {
    return this.shopsService.listerDocumentsIdentite(shopId);
  }

  /**
   * Étape 1 de l'upload direct du logo (13 nov. 2026) — même principe que
   * CatalogController.creerUrlUploadImage : renvoie une URL signée R2 pour
   * l'envoi direct depuis le navigateur, puis l'URL publique définitive à
   * transmettre à `updateInvoiceSettings` (voir ShopsService.creerUrlUploadLogo).
   */
  @Post(":shopId/invoice-settings/logo-upload-url")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  creerUrlUploadLogo(@Param("shopId") shopId: string, @Body() dto: RequestLogoUploadDto) {
    return this.shopsService.creerUrlUploadLogo(shopId, dto.contentType);
  }

  // Signature électronique (7 déc. 2026) — même DTO que le logo (mêmes types
  // d'image autorisés), voir ShopsService.creerUrlUploadSignature.
  @Post(":shopId/invoice-settings/signature-upload-url")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  creerUrlUploadSignature(@Param("shopId") shopId: string, @Body() dto: RequestLogoUploadDto) {
    return this.shopsService.creerUrlUploadSignature(shopId, dto.contentType);
  }

  // Correctif de sécurité (16 oct. 2026, point 2 des propositions du 16 oct.
  // 2026) : cette route n'avait AUCUN @ShopRoles jusqu'ici — n'importe quel
  // membre actif (caissier, magasinier...) pouvait lire la liste complète de
  // l'équipe (emails, téléphones). Alignée sur les mêmes rôles que l'invitation
  // et la suppression ci-dessous.
  @Get(":shopId/staff")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  listStaff(@Param("shopId") shopId: string) {
    return this.shopsService.listStaff(shopId);
  }

  @Post(":shopId/staff")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  inviteStaff(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Body() dto: InviteStaffDto,
  ) {
    return this.shopsService.inviteStaff(shopId, dto, user.id);
  }

  // Modification d'un profil d'équipe déjà actif (16 oct. 2026, point 2 des
  // propositions du 16 oct. 2026) — n'existait pas avant : seules
  // l'invitation (création) et la suppression étaient possibles. Permet de
  // changer le rôle et/ou les écrans de menu accordés ("décocher/cocher ou
  // modifier plus tard").
  @Patch(":shopId/staff/:staffId")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  updateStaff(
    @Param("shopId") shopId: string,
    @Param("staffId") staffId: string,
    @Body() dto: UpdateStaffDto,
  ) {
    return this.shopsService.updateStaff(shopId, staffId, dto);
  }

  @Delete(":shopId/staff/:staffId")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  removeStaff(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("staffId") staffId: string,
  ) {
    return this.shopsService.deactivateStaff(shopId, staffId, user.id);
  }

  // Livreurs propres à la boutique (13 oct. 2026, 1ʳᵉ demande du jour) —
  // mêmes rôles que l'affectation de livreur existante (ShopRoles sur
  // AssignDriverController, delivery.controller.ts), pour rester cohérent :
  // qui peut affecter un livreur peut aussi gérer la liste.
  @Get(":shopId/drivers")
  @UseGuards(ShopMembershipGuard)
  listShopDrivers(@Param("shopId") shopId: string) {
    return this.shopsService.listShopDrivers(shopId);
  }

  @Post(":shopId/drivers")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.SALES_LEAD, StaffRole.STOCK_KEEPER)
  createShopDriver(@Param("shopId") shopId: string, @Body() dto: CreateShopDriverDto) {
    return this.shopsService.createShopDriver(shopId, dto);
  }

  @Patch(":shopId/drivers/:driverId")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER, StaffRole.SALES_LEAD, StaffRole.STOCK_KEEPER)
  updateShopDriver(
    @Param("shopId") shopId: string,
    @Param("driverId") driverId: string,
    @Body() dto: UpdateShopDriverDto,
  ) {
    return this.shopsService.updateShopDriver(shopId, driverId, dto);
  }

  // Zones de livraison (prompt du 15 oct. 2026) — mêmes rôles que les
  // réglages de facturation : qui peut changer les paramètres de la
  // boutique peut aussi déclarer où elle livre.
  @Get(":shopId/delivery-zones")
  @UseGuards(ShopMembershipGuard)
  listDeliveryZones(@Param("shopId") shopId: string) {
    return this.shopsService.listDeliveryZones(shopId);
  }

  @Post(":shopId/delivery-zones")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  addDeliveryZone(@Param("shopId") shopId: string, @Body() dto: AddDeliveryZoneDto) {
    return this.shopsService.addDeliveryZone(shopId, dto);
  }

  @Delete(":shopId/delivery-zones/:zoneId")
  @UseGuards(ShopMembershipGuard)
  @ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
  removeDeliveryZone(@Param("shopId") shopId: string, @Param("zoneId") zoneId: string) {
    return this.shopsService.removeDeliveryZone(shopId, zoneId);
  }
}
