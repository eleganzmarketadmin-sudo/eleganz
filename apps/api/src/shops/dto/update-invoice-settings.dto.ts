import { IsBoolean, IsIn, IsOptional, IsString, IsUrl, MaxLength, ValidateIf } from "class-validator";

/**
 * Identité d'une boutique sur ses documents imprimés (factures, bons de
 * livraison, tickets...) — prompt du 12 oct. 2026 : chaque vendeur doit
 * pouvoir personnaliser ses propres documents avec ses informations. Tous
 * les champs sont facultatifs et peuvent être effacés en envoyant une
 * chaîne vide.
 */
export class UpdateInvoiceSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  invoiceAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  invoicePhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  // Vide = retire le logo ; sinon doit être une URL valide — on ne valide
  // pas l'URL d'une chaîne vide, qui sert justement à effacer le champ.
  @ValidateIf((o) => !!o.invoiceLogoUrl)
  @IsUrl({}, { message: "Le logo doit être une URL valide (https://...)." })
  invoiceLogoUrl?: string;

  // En-tête personnalisé (20 nov. 2026, étalage du champ déjà livré pour le
  // portail Institution) — affiché juste après le nom/libellé du document,
  // avant l'adresse, dans le même style compact que le reste du ticket.
  @IsOptional()
  @IsString()
  @MaxLength(300)
  invoiceHeaderNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  invoiceFooterNote?: string;

  // Préférence de pré-sélection à la caisse (demande du 11 nov. 2026) — voir
  // le commentaire sur Shop.defaultInvoiceType : seulement ces deux valeurs,
  // jamais TICKET/RECEIPT (des choix ponctuels de caisse, pas un défaut de
  // facturation), et INVOICE_FISCAL reste revérifié côté service contre
  // fiscalHomologationConfirmed avant d'être enregistré. `null` efface la
  // préférence (retour au comportement historique de la caisse).
  @IsOptional()
  @ValidateIf((o) => o.defaultInvoiceType !== null)
  @IsIn(["INVOICE_INTERNAL", "INVOICE_FISCAL"])
  defaultInvoiceType?: "INVOICE_INTERNAL" | "INVOICE_FISCAL" | null;

  // Facture normalisée auto-déclarée (14 nov. 2026) — voir le commentaire du
  // champ Shop.normalisationAutoDeclaree dans le schéma : la boutique active
  // ceci elle-même, distinct de fiscalHomologationConfirmed (jamais modifié
  // par ce DTO, réservé à admin-shops.controller.ts).
  @IsOptional()
  @IsBoolean()
  normalisationAutoDeclaree?: boolean;

  // Signature électronique (7 déc. 2026) — même convention d'effacement par
  // chaîne vide que invoiceLogoUrl ci-dessus. Voir Shop.signatureImageUrl
  // dans schema.prisma.
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @ValidateIf((o) => !!o.signatureImageUrl)
  @IsUrl({}, { message: "La signature doit être une URL valide (https://...)." })
  signatureImageUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  signatureLabel?: string;
}
