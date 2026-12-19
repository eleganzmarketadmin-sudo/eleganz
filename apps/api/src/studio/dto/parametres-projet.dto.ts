import { IsIn, IsInt, IsOptional, Min } from "class-validator";
import { FORMATS_EXPORT_AUTORISES, RESOLUTIONS_EXPORT_AUTORISEES } from "../export-avance";
import { GABARIT_IDS_DESIGN } from "../design-gabarits";

const CONFIDENTIALITES_AUTORISEES = ["PARTAGE_EQUIPE", "PRIVE"] as const;

/**
 * Paramètres réels d'un projet (§11 : menu dédié "Export / Paramètres" —
 * "confidentialité, ressources... et plafonds") — voir schema.prisma
 * (StudioProject) et studio.service.ts::mettreAJourParametresProjet pour
 * l'effet opérationnel exact de chaque champ. Tous optionnels : un champ
 * omis garde sa valeur actuelle.
 */
export class MettreAJourParametresProjetDto {
  @IsOptional()
  @IsIn(CONFIDENTIALITES_AUTORISEES)
  confidentialite?: (typeof CONFIDENTIALITES_AUTORISEES)[number];

  // null retiré explicitement en acceptant `| null` côté service — "aucun
  // plafond" doit rester une action possible, pas seulement "en ajouter un".
  @IsOptional()
  @IsInt()
  @Min(1)
  plafondJobsAffinityMensuel?: number | null;

  @IsOptional()
  @IsIn(FORMATS_EXPORT_AUTORISES)
  formatExportDefaut?: (typeof FORMATS_EXPORT_AUTORISES)[number] | null;

  @IsOptional()
  @IsIn(RESOLUTIONS_EXPORT_AUTORISEES)
  resolutionExportDefaut?: (typeof RESOLUTIONS_EXPORT_AUTORISEES)[number] | null;

  // Gabarit par défaut de la collection ("Design et collections", §11) —
  // une simple pré-sélection, jamais un verrou (voir le commentaire sur
  // schema.prisma::StudioProject.gabaritCollectionDefaut).
  @IsOptional()
  @IsIn(GABARIT_IDS_DESIGN)
  gabaritCollectionDefaut?: string | null;
}
