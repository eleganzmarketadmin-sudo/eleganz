import { Body, Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import { StaffRole } from "@eleganz/database";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/jwt-auth.guard";
import { ShopMembershipGuard } from "../shops/shop-membership.guard";
import { ShopRoles } from "../shops/roles.decorator";
import { StudioService } from "./studio.service";
import { CreateStudioProjectDto } from "./dto/create-project.dto";
import { RequestPhotoUploadDto } from "./dto/request-photo-upload.dto";
import { CreateStudioPhotoDto } from "./dto/create-photo.dto";

/**
 * Accès INDÉPENDANT du Studio Créatif IA — "studio photo pro" autonome
 * (cahier des charges transmis le 19 déc. 2026 : "ce module est d'une part
 * indépendant comme studio photo pro"). Seul JwtAuthGuard est appliqué :
 * n'importe quel compte ELEGANZ authentifié peut l'utiliser, quel que soit
 * son rôle/espace (acheteur, staff boutique, partenaire, institution,
 * comptable, livreur, admin) — voir le lien ajouté dans ModulesMenu.tsx.
 * Les projets créés ici ont toujours `shopId: null` (voir StudioService).
 */
@Controller("studio")
@UseGuards(JwtAuthGuard)
export class StudioController {
  constructor(private readonly studioService: StudioService) {}

  @Post("projects")
  creerProjet(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateStudioProjectDto) {
    return this.studioService.creerProjet(user.id, dto);
  }

  @Get("projects")
  listerProjets(@CurrentUser() user: AuthenticatedUser) {
    return this.studioService.listerProjets(user.id);
  }

  @Get("projects/:projectId")
  obtenirProjet(@CurrentUser() user: AuthenticatedUser, @Param("projectId") projectId: string) {
    return this.studioService.obtenirProjet(user.id, projectId);
  }

  @Post("projects/:projectId/photos/upload-url")
  creerUrlUploadPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("projectId") projectId: string,
    @Body() dto: RequestPhotoUploadDto,
  ) {
    return this.studioService.creerUrlUploadPhoto(user.id, projectId, dto.contentType);
  }

  @Post("projects/:projectId/photos")
  ajouterPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("projectId") projectId: string,
    @Body() dto: CreateStudioPhotoDto,
  ) {
    return this.studioService.ajouterPhoto(user.id, projectId, dto);
  }

  @Get("photos/:photoId")
  obtenirPhoto(@CurrentUser() user: AuthenticatedUser, @Param("photoId") photoId: string) {
    return this.studioService.obtenirPhoto(user.id, photoId);
  }
}

/**
 * Accès INTÉGRÉ BOUTIQUE du Studio Créatif IA — ouvert depuis le panneau
 * Gestion pour préparer des photos de catalogue (voir GestionShell.tsx,
 * MenuGestion.STUDIO_CREATIF). Mêmes règles que le reste de Gestion :
 * ShopMembershipGuard vérifie l'appartenance à LA boutique de l'URL, et
 * @ShopRoles restreint aux rôles OWNER/MANAGER — même position que
 * BOOST/STATISTIQUES dans menuGestionParDefaut() (shops.service.ts) :
 * production de visuels = décision éditoriale de la boutique, jamais
 * ouverte par défaut à CASHIER/STOCK_KEEPER/SALES_LEAD/ACCOUNTANT (le
 * propriétaire peut toujours l'accorder à un membre précis via l'override).
 */
@Controller("shops/:shopId/studio")
@UseGuards(JwtAuthGuard, ShopMembershipGuard)
@ShopRoles(StaffRole.OWNER, StaffRole.MANAGER)
export class ShopStudioController {
  constructor(private readonly studioService: StudioService) {}

  @Post("projects")
  creerProjet(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Body() dto: CreateStudioProjectDto,
  ) {
    return this.studioService.creerProjet(user.id, dto, shopId);
  }

  @Get("projects")
  listerProjets(@CurrentUser() user: AuthenticatedUser, @Param("shopId") shopId: string) {
    return this.studioService.listerProjets(user.id, shopId);
  }

  @Get("projects/:projectId")
  obtenirProjet(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("projectId") projectId: string,
  ) {
    return this.studioService.obtenirProjet(user.id, projectId, shopId);
  }

  @Post("projects/:projectId/photos/upload-url")
  creerUrlUploadPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("projectId") projectId: string,
    @Body() dto: RequestPhotoUploadDto,
  ) {
    return this.studioService.creerUrlUploadPhoto(user.id, projectId, dto.contentType, shopId);
  }

  @Post("projects/:projectId/photos")
  ajouterPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("projectId") projectId: string,
    @Body() dto: CreateStudioPhotoDto,
  ) {
    return this.studioService.ajouterPhoto(user.id, projectId, dto, shopId);
  }

  @Get("photos/:photoId")
  obtenirPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
  ) {
    return this.studioService.obtenirPhoto(user.id, photoId, shopId);
  }
}
