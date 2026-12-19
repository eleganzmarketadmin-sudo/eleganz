import { IsIn } from "class-validator";

// Mêmes types que RequestImageUploadDto (catalogue) — RAW/DNG/PSD du
// cahier des charges (§13) restent hors-périmètre de ce premier incrément :
// sharp (moteur de traitement, voir studio.service.ts) ne les décode pas de
// façon fiable sans libvips compilé avec le support RAW, non garanti sur
// l'environnement de déploiement.
const TYPES_AUTORISES = ["image/jpeg", "image/png", "image/webp"] as const;

export class RequestPhotoUploadDto {
  @IsIn(TYPES_AUTORISES, {
    message: "Type d'image non pris en charge pour le Studio Créatif (jpeg, png ou webp uniquement).",
  })
  contentType!: (typeof TYPES_AUTORISES)[number];
}
