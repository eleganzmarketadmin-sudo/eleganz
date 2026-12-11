import { IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Min, MaxLength } from "class-validator";
// `Type(() => Number)` est indispensable sur chaque champ `@IsNumber()` qui
// reflète une colonne Prisma `Decimal` (11 déc. 2026, bug remonté par le
// propriétaire : l'adresse éditée dans "Coordonnées & réseaux sociaux" ne
// se répercutait jamais dans le pied de page après enregistrement). Cause
// racine : `Prisma.Decimal` sérialise en JSON comme une CHAÎNE (son
// `toJSON()` appelle `toString()` — confirmé empiriquement, voir le commit
// qui introduit ce commentaire), donc `GET /admin/platform-settings`
// renvoie par exemple `driverOpeningFee: "10"`, pas `10`. Le formulaire
// "Coordonnées" (apps/web/.../admin/parametres/page.tsx, fonction
// enregistrer()) soumettait par erreur TOUT l'état `valeurs` au lieu des
// seuls champs qu'il affiche — contrairement aux autres formulaires de ce
// même écran (enregistrerFiscal/enregistrerIdentite), qui eux ciblent
// explicitement leurs propres champs. Comme driverOpeningFee,
// driverMonthlyFee, comptableMonthlyFee, comptableYearlyFee,
// boostCreditLancementNouvelleBoutiqueUSD et boostExterneFraisMinimumUSD
// ont tous une valeur par défaut en base (jamais `null`), ils étaient
// TOUJOURS présents dans cette soumission — et `ValidationPipe({
// transform: true })` SANS `enableImplicitConversion` ne convertit pas une
// chaîne en nombre pour `@IsNumber()` : la validation échouait, donc le
// PATCH entier (adresse comprise) était rejeté avec un 400, à chaque fois,
// silencieusement pour quiconque ne lisait pas le message d'erreur. Le
// formulaire a été corrigé pour ne plus envoyer que ses propres champs,
// mais ce décorateur protège aussi tout autre appelant (actuel ou futur)
// qui renverrait un de ces champs tel quel après une lecture — y compris
// admin/tarifs/page.tsx, qui convertissait déjà manuellement avec
// `Number(...)` avant cet correctif. Testé : transforme "10.00" → 10,
// laisse `null`/`undefined` inchangés (ne les remplace jamais par 0).
import { Type } from "class-transformer";

/**
 * Coordonnées officielles de la plateforme ELEGANZ, modifiables depuis le
 * Centre de pilotage (prompt du 12 oct. 2026). Tous facultatifs — un champ
 * envoyé comme chaîne vide efface l'information plutôt que de la laisser
 * inchangée. Pas de validation stricte de format (URL/email) : un admin
 * doit pouvoir coller un lien WhatsApp/Telegram tel quel sans friction.
 */
export class UpdatePlatformSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  website?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  supportEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  supportPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  whatsappLink?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  telegramLink?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  tiktokUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  instagramUrl?: string;

  // Identité d'ELEGANZ elle-même sur les documents PDF qu'elle exporte
  // (20 nov. 2026, étalage du en-tête/pied de page personnalisés déjà
  // livré pour le portail Institution) — `address` ci-dessus existe déjà ;
  // seuls le logo et les deux notes manquaient. Vide = efface le champ.
  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  headerNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  footerNote?: string;

  // Fonctionnalités IA prévues mais coupées par défaut (voir schema.prisma) —
  // l'admin les active lui-même une fois un fournisseur choisi et payé.
  @IsOptional()
  @IsBoolean()
  photoSearchEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  adStudioEnabled?: boolean;

  // Paiement échelonné (26 nov. 2026) — interrupteur global, voir le
  // commentaire sur PlatformSettings.paiementEchelonneActivePlateforme
  // dans schema.prisma. `false` par défaut.
  @IsOptional()
  @IsBoolean()
  paiementEchelonneActivePlateforme?: boolean;

  // --- ELEGANZ BOOST : paramètres plateforme (27 nov. 2026) — voir le
  // commentaire sur ces mêmes champs dans schema.prisma.
  @IsOptional()
  @IsInt()
  @Min(0)
  boostPlafondSponsoriseResultatsPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  boostCreditLancementNouvelleBoutiqueUSD?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  boostRemisePremierBoostPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  boostRemisePremierBoostPlafondUSD?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  boostTauxChargesDirectesPct?: number;

  // ELEGANZ BOOST 360° (27 nov. 2026) — intégration réelle aux régies
  // publicitaires externes, chaque boutique payant directement son propre
  // compte publicitaire ; voir boost-externe.service.ts.
  @IsOptional()
  @IsBoolean()
  boostExterneActif?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  boostExterneFraisPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  boostExterneFraisMinimumUSD?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  boostExterneAudienceGeoParDefaut?: string;

  // Tarification de l'espace livreur (prompt du 13 oct. 2026, point 1) —
  // 100 % paramétrable depuis le Centre de pilotage, sans redéploiement.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  driverOpeningFee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  driverMonthlyFee?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  driverFreeMonths?: number;

  // Tarification d'ELEGANZ Secourable (prompt du 13 oct. 2026, §14).
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  comptableMonthlyFee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  comptableYearlyFee?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  comptableFreeMonths?: number;

  // Taux de commission (%) par défaut sur les transactions ELEGANZ Market
  // (14 oct. 2026, plan commercial) — utilisé quand le bouquet Marketplace
  // de la boutique n'en fixe pas un lui-même.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  marketplaceCommissionRateDefault?: number;

  // Exonération de commission Marketplace (14 nov. 2026) — nombre de mois
  // sans reversement de commission, décomptés depuis Shop.freeTrialStartedAt.
  // Voir le commentaire sur PlatformSettings.marketplaceCommissionFreeMonths.
  @IsOptional()
  @IsInt()
  @Min(0)
  marketplaceCommissionFreeMonths?: number;

  // Plancher de la commission Marketplace, en montant absolu USD (14 nov.
  // 2026) — voir PlatformSettings.marketplaceCommissionMinAmount.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  marketplaceCommissionMinAmount?: number;

  // Commission ELEGANZ sur les prêts décaissés via le portail institutions
  // (14 nov. 2026) — voir PlatformSettings.institutionLoanCommissionRateDefault.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  institutionLoanCommissionRateDefault?: number;

  // Plancher/plafond en montant absolu (14 nov. 2026) — voir le commentaire
  // sur PlatformSettings.institutionLoanCommissionMinAmount/MaxAmount.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  institutionLoanCommissionMinAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  institutionLoanCommissionMaxAmount?: number;

  // Services à la carte (14 oct. 2026, plan commercial) — voir
  // AiCreditsModule et schema.prisma pour le détail de chaque champ.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  aiCreditUnitPrice?: number;

  @IsOptional()
  @IsBoolean()
  smsWhatsappPremiumEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  smsWhatsappPremiumMonthlyFee?: number;

  // Interrupteurs de canaux de notification (demande UX du 15 oct. 2026,
  // point 3/8) — seul NotificationsService les consulte ; e-mail et SMS
  // restent sans effet pratique tant qu'aucun fournisseur d'envoi n'est
  // branché, par choix explicite (voir notifications.service.ts).
  @IsOptional()
  @IsBoolean()
  notificationsInAppEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  notificationsEmailEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  notificationsSmsEnabled?: boolean;

  // Chatbox native (demande UX du 15 oct. 2026, point 3) — interrupteur
  // global de la bulle flottante, lu publiquement (voir publicFeatures ci-
  // dessous) car chaque espace authentifié doit savoir s'il faut l'afficher.
  @IsOptional()
  @IsBoolean()
  chatWidgetEnabled?: boolean;

  // Identité fiscale d'ELEGANZ en tant que société (16 oct. 2026, point 2) —
  // alimente le dossier crédit et le rapport annuel de la plateforme.
  @IsOptional()
  @IsString()
  @MaxLength(200)
  platformFiscalLegalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  platformFiscalIdNumber?: string;

  // RCCM distinct du NIF (13 nov. 2026, signalement point 4) — voir
  // schema.prisma, PlatformSettings.platformFiscalRccm.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  platformFiscalRccm?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  platformFiscalAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  platformFiscalRegime?: string;

  @IsOptional()
  @IsDateString()
  platformFoundedAt?: string;

  // Relances numérotées + pénalités de retard (16 nov. 2026, chantier
  // relances/recouvrement) — tous les paliers sont réglables (décision du
  // propriétaire), partagés par les trois domaines de facturation
  // (boutiques/livreurs/comptable) : une seule politique, un seul écran.
  // Validés strictement croissants par AdminSettingsService.update() via
  // dunning.util.validerSeuilsCroissants avant écriture.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  invoiceLatePenaltyRatePercent?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  invoicePenaltyGraceDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  reminderDay1Offset?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  reminderDay2Offset?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  reminderDay3Offset?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  warningDayOffset?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  suspensionDayOffset?: number;

  @IsOptional()
  @IsBoolean()
  notificationsWhatsappEnabled?: boolean;

  // Devise d'affichage par défaut (19 nov. 2026, demande du propriétaire :
  // "donner la possibilité de choisir [...] le choix de la devise à
  // afficher par défaut au niveau du centre de pilotage") — n'affecte
  // jamais un montant déjà enregistré, seulement comment il est PRÉSENTÉ ;
  // chaque utilisateur peut la remplacer par sa propre préférence (voir
  // apps/web/app/lib/display-currency.tsx), ceci n'est que le repli quand
  // aucune préférence personnelle n'est enregistrée.
  @IsOptional()
  @IsIn(["USD", "CDF"])
  defaultDisplayCurrency?: string;
}
