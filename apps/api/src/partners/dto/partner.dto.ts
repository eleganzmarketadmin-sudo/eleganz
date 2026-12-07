import { IsBoolean, IsEmail, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";
import { PartnerNature } from "@eleganz/database";

/**
 * Création d'un partenaire d'affaires (7 déc. 2026, 4ᵉ volet) — contrairement
 * à InviteStaffDto (../../shops/dto/invite-staff.dto.ts), un email est exigé
 * ici ET un compte ELEGANZ est créé à la volée s'il n'existe pas déjà : voir
 * le commentaire sur UserRole.SHOP_PARTNER dans schema.prisma pour pourquoi ce
 * module s'écarte volontairement de la convention "le collaborateur doit déjà
 * avoir un compte".
 */
export class CreateShopPartnerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  whatsapp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  companyName?: string;

  // Nature commerciale, purement informative — voir le commentaire sur
  // ShopPartner.nature dans schema.prisma.
  @IsOptional()
  @IsEnum(PartnerNature)
  nature?: PartnerNature;

  // Délai de paiement accordé, en jours (ex. 30 = "net 30") — absent =
  // réglé au même rythme qu'un achat classique (voir le commentaire sur
  // ShopPartner.paymentTermsDays dans schema.prisma).
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  paymentTermsDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateShopPartnerDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  companyName?: string;

  @IsOptional()
  @IsEnum(PartnerNature)
  nature?: PartnerNature;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  whatsapp?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  paymentTermsDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

// Réinitialisation du mot de passe d'un partenaire par la boutique (même
// besoin que AdminUsersService.resetPassword : le partenaire a pu perdre le
// mot de passe généré à sa création, jamais stocké en clair).
export class ResetShopPartnerPasswordDto {
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  newPassword?: string;
}
