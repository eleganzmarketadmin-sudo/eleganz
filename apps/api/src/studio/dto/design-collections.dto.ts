import { IsHexColor, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { GABARIT_IDS_DESIGN } from "../design-gabarits";

/**
 * Création d'une composition "Design et collections" (§11 du cahier des
 * charges) à partir d'un concept déjà exporté — voir design-gabarits.ts
 * pour ce que chaque gabarit produit réellement.
 */
export class CreerDesignDto {
  @IsIn(GABARIT_IDS_DESIGN)
  gabarit!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  titre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sousTitre?: string;

  // Couleur d'accent au format "#rrggbb" — class-validator@IsHexColor
  // accepte aussi les formats courts/sans "#", mais design-gabarits.ts
  // revalide strictement côté composition (regex stricte) et retombe sur
  // une couleur par défaut si jamais invalide : double garde, jamais une
  // confiance aveugle dans une seule couche de validation.
  @IsOptional()
  @IsString()
  @IsHexColor()
  accentHex?: string;
}
