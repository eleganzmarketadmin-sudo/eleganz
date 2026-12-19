import { IsIn } from "class-validator";
import { FORMATS_EXPORT_AUTORISES, RESOLUTIONS_EXPORT_AUTORISEES } from "../export-avance";

/**
 * Export avancé d'un concept (§11 : menu dédié "Export / Paramètres" —
 * "formats, destinations, profils") — voir export-avance.ts pour ce que
 * chaque format/résolution produit réellement.
 */
export class ExporterConceptAvanceDto {
  @IsIn(FORMATS_EXPORT_AUTORISES)
  format!: (typeof FORMATS_EXPORT_AUTORISES)[number];

  @IsIn(RESOLUTIONS_EXPORT_AUTORISEES)
  resolution!: (typeof RESOLUTIONS_EXPORT_AUTORISEES)[number];
}
