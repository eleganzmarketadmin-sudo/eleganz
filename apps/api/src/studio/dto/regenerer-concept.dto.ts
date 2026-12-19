import { IsBoolean, IsNumber, IsOptional, IsUUID } from "class-validator";

/** Sélection d'une variante (§11 : commande "sélection") — purement déclaratif. */
export class DefinirSelectionConceptDto {
  @IsBoolean()
  selectionnee!: boolean;
}

/**
 * Régénération paramétrée d'une seule variante (§11 : "régénérer une seule
 * variante"). Tous les champs sont optionnels — un champ omis garde la
 * valeur actuelle du concept (voir studio.service.ts::regenererConcept, qui
 * part de `normaliserParametresConcept` puis applique ces overrides).
 * Les bornes réelles sont appliquées dans recettes.ts::clamperParametresPersonnalises
 * — jamais fait confiance à ces valeurs telles quelles.
 */
export class RegenererConceptDto {
  @IsOptional()
  @IsNumber()
  pente?: number;

  @IsOptional()
  @IsNumber()
  liftExposition?: number;

  @IsOptional()
  @IsNumber()
  rechauffement?: number;

  @IsOptional()
  @IsNumber()
  saturation?: number;

  @IsOptional()
  @IsNumber()
  sigmaNettete?: number;

  @IsOptional()
  @IsBoolean()
  noirEtBlanc?: boolean;
}

/**
 * Combinaison de deux concepts existants de la MÊME photo (§11 : "combiner
 * décor et lumière") — voir le commentaire au-dessus de recetteParametree
 * dans recettes.ts pour ce que "combiner" signifie réellement sur ce moteur
 * déterministe (des réglages, jamais un montage de pixels de deux images).
 */
export class CombinerConceptsDto {
  // Concept source pour l'exposition/le contraste.
  @IsUUID()
  conceptLumiereId!: string;

  // Concept source pour la teinte/saturation (le "décor" au sens couleur,
  // pas un vrai changement de scène — voir recettes.ts).
  @IsUUID()
  conceptCouleurId!: string;
}
