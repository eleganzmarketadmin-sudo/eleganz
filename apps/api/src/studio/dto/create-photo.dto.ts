import { IsIn, IsString, MinLength } from "class-validator";

const TYPES_AUTORISES = ["image/jpeg", "image/png", "image/webp"] as const;

// Appelé par le client APRÈS son PUT direct réussi vers R2 (même convention
// que CatalogService.creerUrlUploadImage — jamais de transit du fichier par
// notre serveur à cette étape) : `key`/`publicUrl` viennent tels quels de la
// réponse de /photos/upload-url, jamais reconstruits côté client. C'est cet
// appel qui fait foi de l'upload et déclenche aussitôt le traitement (voir
// studio.service.ts::ajouterPhoto) — `studio.service.ts` revérifie tout
// (dimensions, poids réel, format) en retéléchargeant l'objet lui-même,
// jamais sur la seule foi d'une valeur déclarée par le client.
export class CreateStudioPhotoDto {
  @IsString()
  @MinLength(1)
  key!: string;

  @IsString()
  @MinLength(1)
  publicUrl!: string;

  @IsIn(TYPES_AUTORISES)
  contentType!: (typeof TYPES_AUTORISES)[number];
}
