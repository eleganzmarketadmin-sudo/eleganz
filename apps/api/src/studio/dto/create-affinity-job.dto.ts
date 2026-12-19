import { IsIn, IsObject, IsOptional, IsString, IsUUID } from "class-validator";
import { RECETTES_AFFINITY } from "../affinity-scripts";

const SCRIPT_IDS = Object.keys(RECETTES_AFFINITY) as [string, ...string[]];

/**
 * Demande de création d'un travail du pont Affinity. Le client ne choisit
 * qu'un scriptId parmi les recettes prédéfinies (affinity-scripts.ts) et
 * leurs paramètres documentés — jamais de JavaScript, jamais de scriptId
 * libre (voir la règle de sécurité dans affinity-scripts.ts).
 */
export class CreateAffinityJobDto {
  @IsIn(SCRIPT_IDS, { message: "scriptId inconnu — seules les recettes prédéfinies sont acceptées." })
  scriptId!: string;

  @IsOptional()
  @IsUUID()
  conceptId?: string;

  @IsOptional()
  @IsObject()
  parametres?: Record<string, string>;
}

export class RecupererResultatAffinityJobDto {
  @IsString()
  resultatKey!: string;

  @IsString()
  resultatUrl!: string;
}

export class EchecAffinityJobDto {
  @IsString()
  erreur!: string;
}
