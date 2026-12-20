import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { IsIn, IsString } from "class-validator";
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
import { CreateAffinityJobDto, EchecAffinityJobDto, RecupererResultatAffinityJobDto } from "./dto/create-affinity-job.dto";
import { SoumettreQualiteDto } from "./dto/soumettre-qualite.dto";
import { RegenererConceptDto, CombinerConceptsDto, DefinirSelectionConceptDto } from "./dto/regenerer-concept.dto";
import { ExporterConceptAvanceDto } from "./dto/export-avance.dto";
import { MettreAJourParametresProjetDto } from "./dto/parametres-projet.dto";
import { CreerDesignDto } from "./dto/design-collections.dto";
import { EnvoyerMessageDirecteurDto } from "./dto/directeur-artistique.dto";

const TYPES_RESULTAT_AUTORISES = ["image/jpeg", "image/png", "image/webp"] as const;

class PrendreEnChargeDto {
  @IsString()
  nomAgent!: string;
}

class DemandeUrlResultatDto {
  @IsIn(TYPES_RESULTAT_AUTORISES)
  contentType!: (typeof TYPES_RESULTAT_AUTORISES)[number];
}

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

  // "Gestion des erreurs" / "reprise après interruption" (§4, §12 du cahier
  // des charges) — voir studio.service.ts::reessayerPhoto.
  @Post("photos/:photoId/reessayer")
  reessayerPhoto(@CurrentUser() user: AuthenticatedUser, @Param("photoId") photoId: string) {
    return this.studioService.reessayerPhoto(user.id, photoId);
  }

  // Retrait d'une photo de la galerie (§4/§12) — voir
  // studio.service.ts::supprimerPhoto.
  @Delete("photos/:photoId")
  supprimerPhoto(@CurrentUser() user: AuthenticatedUser, @Param("photoId") photoId: string) {
    return this.studioService.supprimerPhoto(user.id, photoId);
  }

  // Grille qualité à 100 points (§13 du cahier des charges, étape 5
  // "Qualité") — voir studio.service.ts::soumettreQualiteConcept.
  @Post("concepts/:conceptId/qualite")
  soumettreQualite(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conceptId") conceptId: string,
    @Body() dto: SoumettreQualiteDto,
  ) {
    return this.studioService.soumettreQualiteConcept(user.id, conceptId, dto);
  }

  // Historique de versions, régénération et combinaison (§11 : "revenir à
  // une version", "régénérer une seule variante", "combiner décor et
  // lumière") — voir studio.service.ts pour ce que chacune signifie
  // réellement sur le moteur déterministe.
  @Post("concepts/:conceptId/selection")
  definirSelection(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conceptId") conceptId: string,
    @Body() dto: DefinirSelectionConceptDto,
  ) {
    return this.studioService.definirSelectionConcept(user.id, conceptId, dto);
  }

  @Get("concepts/:conceptId/revisions")
  listerRevisions(@CurrentUser() user: AuthenticatedUser, @Param("conceptId") conceptId: string) {
    return this.studioService.listerRevisionsConcept(user.id, conceptId);
  }

  @Post("concepts/:conceptId/regenerer")
  regenererConcept(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conceptId") conceptId: string,
    @Body() dto: RegenererConceptDto,
  ) {
    return this.studioService.regenererConcept(user.id, conceptId, dto);
  }

  @Post("concepts/:conceptId/revisions/:revisionId/restaurer")
  restaurerRevision(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conceptId") conceptId: string,
    @Param("revisionId") revisionId: string,
  ) {
    return this.studioService.restaurerRevisionConcept(user.id, conceptId, revisionId);
  }

  @Post("photos/:photoId/combiner")
  combinerConcepts(
    @CurrentUser() user: AuthenticatedUser,
    @Param("photoId") photoId: string,
    @Body() dto: CombinerConceptsDto,
  ) {
    return this.studioService.combinerConcepts(user.id, photoId, dto);
  }

  // ───────────────────────────────────────────────────────────────────
  // Pont Affinity (19 déc. 2026) — demande d'un travail, consultable
  // depuis n'importe quel accès (indépendant ou boutique, voir plus bas
  // dans ShopStudioController), mais la file d'attente de l'agent-pont
  // ci-dessous est volontairement SCOPÉE PAR COMPTE, jamais par boutique
  // (voir studio.service.ts::listerJobsEnAttente) : un seul agent tourne
  // sur l'ordinateur d'une personne, pas par boutique.
  // ───────────────────────────────────────────────────────────────────

  @Post("photos/:photoId/affinity-jobs")
  creerJobAffinity(
    @CurrentUser() user: AuthenticatedUser,
    @Param("photoId") photoId: string,
    @Body() dto: CreateAffinityJobDto,
  ) {
    return this.studioService.creerJobAffinity(user.id, photoId, dto);
  }

  @Get("photos/:photoId/affinity-jobs")
  listerJobsAffinity(@CurrentUser() user: AuthenticatedUser, @Param("photoId") photoId: string) {
    return this.studioService.listerJobsAffinity(user.id, photoId);
  }

  // Centre Affinity dédié (§11) — journal global et catalogue, scopés par
  // compte (voir studio.service.ts::listerJournalAffinity).
  @Get("affinity/journal")
  listerJournalAffinity(@CurrentUser() user: AuthenticatedUser) {
    return this.studioService.listerJournalAffinity(user.id);
  }

  @Get("affinity/capacites")
  listerCapacitesAffinity() {
    return this.studioService.listerCapacitesAffinity();
  }

  // Production / Qualité dédiée (§11) — voir
  // studio.service.ts::obtenirTableauProductionQualite.
  @Get("production-qualite")
  obtenirTableauProductionQualite(@CurrentUser() user: AuthenticatedUser) {
    return this.studioService.obtenirTableauProductionQualite(user.id);
  }

  // Export / Paramètres dédié (§11) — voir studio.service.ts pour l'effet
  // réel de chaque réglage et export-avance.ts pour le moteur de
  // ré-encodage.
  @Get("projects/:projectId/parametres")
  obtenirParametresProjet(@CurrentUser() user: AuthenticatedUser, @Param("projectId") projectId: string) {
    return this.studioService.obtenirParametresProjet(user.id, projectId);
  }

  @Patch("projects/:projectId/parametres")
  mettreAJourParametresProjet(
    @CurrentUser() user: AuthenticatedUser,
    @Param("projectId") projectId: string,
    @Body() dto: MettreAJourParametresProjetDto,
  ) {
    return this.studioService.mettreAJourParametresProjet(user.id, projectId, dto);
  }

  @Get("concepts/:conceptId/exports")
  listerExportsConcept(@CurrentUser() user: AuthenticatedUser, @Param("conceptId") conceptId: string) {
    return this.studioService.listerExportsConcept(user.id, conceptId);
  }

  @Post("concepts/:conceptId/exports")
  exporterConceptAvance(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conceptId") conceptId: string,
    @Body() dto: ExporterConceptAvanceDto,
  ) {
    return this.studioService.exporterConceptAvance(user.id, conceptId, dto);
  }

  // "exporter les trois" (§11, carte de chaque photographie).
  @Post("photos/:photoId/exporter-tout")
  exporterToutesVariantesPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("photoId") photoId: string,
    @Body() dto: ExporterConceptAvanceDto,
  ) {
    return this.studioService.exporterToutesVariantesPhoto(user.id, photoId, dto);
  }

  // Bibliothèque dédiée (§11) — voir studio.service.ts pour ce qui est
  // réellement catalogué (recettes/modèles statiques, styles appréciés
  // réels) et ce qui ne l'est pas encore (LUT/textures/polices/licences).
  @Get("bibliotheque/modeles")
  listerModelesRetouche() {
    return this.studioService.listerModelesRetouche();
  }

  @Get("bibliotheque/styles-apprecies")
  listerStylesApprecies(@CurrentUser() user: AuthenticatedUser) {
    return this.studioService.listerStylesApprecies(user.id);
  }

  // Design et collections (§11) — catalogue de gabarits natifs (sharp +
  // SVG), voir design-gabarits.ts.
  @Get("design/gabarits")
  listerGabaritsDesign() {
    return this.studioService.listerGabaritsDesign();
  }

  @Post("concepts/:conceptId/designs")
  creerDesign(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conceptId") conceptId: string,
    @Body() dto: CreerDesignDto,
  ) {
    return this.studioService.creerDesign(user.id, conceptId, dto);
  }

  @Get("projects/:projectId/designs")
  listerDesignsProjet(@CurrentUser() user: AuthenticatedUser, @Param("projectId") projectId: string) {
    return this.studioService.listerDesignsProjet(user.id, projectId);
  }

  // Directeur artistique conversationnel (§11, "carte de chaque
  // photographie") — voir directeur-artistique.ts pour l'appel API réel.
  @Get("photos/:photoId/directeur-artistique/messages")
  listerConversationDirecteur(@CurrentUser() user: AuthenticatedUser, @Param("photoId") photoId: string) {
    return this.studioService.listerConversationDirecteur(user.id, photoId);
  }

  @Post("photos/:photoId/directeur-artistique/messages")
  envoyerMessageDirecteur(
    @CurrentUser() user: AuthenticatedUser,
    @Param("photoId") photoId: string,
    @Body() dto: EnvoyerMessageDirecteurDto,
  ) {
    return this.studioService.envoyerMessageDirecteur(user.id, photoId, dto);
  }

  /**
   * Les quatre routes suivantes sont appelées par l'agent-pont local
   * (bridge-agent/bridge.js), jamais par le navigateur : il s'authentifie
   * avec le JETON DE LA MÊME PERSONNE (aucun compte de service séparé pour
   * ce premier incrément), donc ces routes vivent ici plutôt que sous
   * /shops/:shopId/studio.
   */
  @Get("affinity-jobs/en-attente")
  listerJobsEnAttente(@CurrentUser() user: AuthenticatedUser) {
    return this.studioService.listerJobsEnAttente(user.id);
  }

  @Post("affinity-jobs/:jobId/prendre-en-charge")
  prendreEnChargeJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param("jobId") jobId: string,
    @Body() dto: PrendreEnChargeDto,
  ) {
    return this.studioService.prendreEnChargeJob(user.id, jobId, dto.nomAgent);
  }

  @Post("affinity-jobs/:jobId/resultat-url")
  creerUrlResultatJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param("jobId") jobId: string,
    @Body() dto: DemandeUrlResultatDto,
  ) {
    return this.studioService.creerUrlResultatJob(user.id, jobId, dto.contentType);
  }

  @Post("affinity-jobs/:jobId/terminer")
  terminerJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param("jobId") jobId: string,
    @Body() dto: RecupererResultatAffinityJobDto,
  ) {
    return this.studioService.terminerJob(user.id, jobId, dto.resultatKey, dto.resultatUrl);
  }

  @Post("affinity-jobs/:jobId/echouer")
  echouerJob(@CurrentUser() user: AuthenticatedUser, @Param("jobId") jobId: string, @Body() dto: EchecAffinityJobDto) {
    return this.studioService.echouerJob(user.id, jobId, dto.erreur);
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

  @Post("photos/:photoId/reessayer")
  reessayerPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
  ) {
    return this.studioService.reessayerPhoto(user.id, photoId, shopId);
  }

  @Delete("photos/:photoId")
  supprimerPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
  ) {
    return this.studioService.supprimerPhoto(user.id, photoId, shopId);
  }

  @Post("concepts/:conceptId/qualite")
  soumettreQualite(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
    @Body() dto: SoumettreQualiteDto,
  ) {
    return this.studioService.soumettreQualiteConcept(user.id, conceptId, dto, shopId);
  }

  @Post("concepts/:conceptId/selection")
  definirSelection(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
    @Body() dto: DefinirSelectionConceptDto,
  ) {
    return this.studioService.definirSelectionConcept(user.id, conceptId, dto, shopId);
  }

  @Get("concepts/:conceptId/revisions")
  listerRevisions(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
  ) {
    return this.studioService.listerRevisionsConcept(user.id, conceptId, shopId);
  }

  @Post("concepts/:conceptId/regenerer")
  regenererConcept(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
    @Body() dto: RegenererConceptDto,
  ) {
    return this.studioService.regenererConcept(user.id, conceptId, dto, shopId);
  }

  @Post("concepts/:conceptId/revisions/:revisionId/restaurer")
  restaurerRevision(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
    @Param("revisionId") revisionId: string,
  ) {
    return this.studioService.restaurerRevisionConcept(user.id, conceptId, revisionId, shopId);
  }

  @Post("photos/:photoId/combiner")
  combinerConcepts(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
    @Body() dto: CombinerConceptsDto,
  ) {
    return this.studioService.combinerConcepts(user.id, photoId, dto, shopId);
  }

  @Post("photos/:photoId/affinity-jobs")
  creerJobAffinity(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
    @Body() dto: CreateAffinityJobDto,
  ) {
    return this.studioService.creerJobAffinity(user.id, photoId, dto, shopId);
  }

  @Get("photos/:photoId/affinity-jobs")
  listerJobsAffinity(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
  ) {
    return this.studioService.listerJobsAffinity(user.id, photoId, shopId);
  }

  // Centre Affinity dédié (§11) — mêmes méthodes que l'accès indépendant,
  // toujours scopées par compte et non par boutique (voir
  // studio.service.ts::listerJournalAffinity) : shopId n'est accepté ici
  // que pour que la route existe sous /shops/:shopId/studio, jamais utilisé
  // pour filtrer.
  @Get("affinity/journal")
  listerJournalAffinity(@CurrentUser() user: AuthenticatedUser) {
    return this.studioService.listerJournalAffinity(user.id);
  }

  @Get("affinity/capacites")
  listerCapacitesAffinity() {
    return this.studioService.listerCapacitesAffinity();
  }

  // Production / Qualité dédiée (§11) — à la différence du journal
  // Affinity, ici shopId FILTRE réellement (toute la boutique, pas que le
  // compte courant) — voir studio.service.ts::obtenirTableauProductionQualite.
  @Get("production-qualite")
  obtenirTableauProductionQualite(@CurrentUser() user: AuthenticatedUser, @Param("shopId") shopId: string) {
    return this.studioService.obtenirTableauProductionQualite(user.id, shopId);
  }

  // Export / Paramètres dédié (§11) — mêmes méthodes que l'accès
  // indépendant, shopId appliqué pour les vérifications d'accès (voir
  // studio.service.ts::verifierAcces).
  @Get("projects/:projectId/parametres")
  obtenirParametresProjet(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("projectId") projectId: string,
  ) {
    return this.studioService.obtenirParametresProjet(user.id, projectId, shopId);
  }

  @Patch("projects/:projectId/parametres")
  mettreAJourParametresProjet(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("projectId") projectId: string,
    @Body() dto: MettreAJourParametresProjetDto,
  ) {
    return this.studioService.mettreAJourParametresProjet(user.id, projectId, dto, shopId);
  }

  @Get("concepts/:conceptId/exports")
  listerExportsConcept(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
  ) {
    return this.studioService.listerExportsConcept(user.id, conceptId, shopId);
  }

  @Post("concepts/:conceptId/exports")
  exporterConceptAvance(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
    @Body() dto: ExporterConceptAvanceDto,
  ) {
    return this.studioService.exporterConceptAvance(user.id, conceptId, dto, shopId);
  }

  @Post("photos/:photoId/exporter-tout")
  exporterToutesVariantesPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
    @Body() dto: ExporterConceptAvanceDto,
  ) {
    return this.studioService.exporterToutesVariantesPhoto(user.id, photoId, dto, shopId);
  }

  // Bibliothèque dédiée (§11) — le catalogue de modèles est identique quel
  // que soit l'accès (données statiques, jamais scopées) ; les styles
  // appréciés sont scopés à TOUTE la boutique (shopId filtre réellement,
  // même règle que production-qualite).
  @Get("bibliotheque/modeles")
  listerModelesRetouche() {
    return this.studioService.listerModelesRetouche();
  }

  @Get("bibliotheque/styles-apprecies")
  listerStylesApprecies(@CurrentUser() user: AuthenticatedUser, @Param("shopId") shopId: string) {
    return this.studioService.listerStylesApprecies(user.id, shopId);
  }

  // Design et collections (§11) — le catalogue de gabarits est identique
  // quel que soit l'accès (données statiques, jamais scopées).
  @Get("design/gabarits")
  listerGabaritsDesign() {
    return this.studioService.listerGabaritsDesign();
  }

  @Post("concepts/:conceptId/designs")
  creerDesign(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("conceptId") conceptId: string,
    @Body() dto: CreerDesignDto,
  ) {
    return this.studioService.creerDesign(user.id, conceptId, dto, shopId);
  }

  @Get("projects/:projectId/designs")
  listerDesignsProjet(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("projectId") projectId: string,
  ) {
    return this.studioService.listerDesignsProjet(user.id, projectId, shopId);
  }

  @Get("photos/:photoId/directeur-artistique/messages")
  listerConversationDirecteur(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
  ) {
    return this.studioService.listerConversationDirecteur(user.id, photoId, shopId);
  }

  @Post("photos/:photoId/directeur-artistique/messages")
  envoyerMessageDirecteur(
    @CurrentUser() user: AuthenticatedUser,
    @Param("shopId") shopId: string,
    @Param("photoId") photoId: string,
    @Body() dto: EnvoyerMessageDirecteurDto,
  ) {
    return this.studioService.envoyerMessageDirecteur(user.id, photoId, dto, shopId);
  }
}
