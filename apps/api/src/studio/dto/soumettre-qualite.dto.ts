import { IsArray, IsBoolean, IsOptional } from "class-validator";

/**
 * Soumission humaine de la grille qualité à 100 points (§13 du cahier des
 * charges, étape 5 "Qualité") — voir qualite.ts pour la liste fermée des 10
 * critères valides (CRITERES_QUALITE). `criteres` ne contient que les
 * critères que la personne modifie ; les autres gardent leur valeur
 * actuelle (automatique ou déjà saisie précédemment). Validation fine
 * (clé connue, points dans les bornes 0..pointsMax du critère) faite dans
 * StudioService.soumettreQualiteConcept — pas ici, pour rester proche de
 * la source de vérité unique (CRITERES_QUALITE) plutôt que de la dupliquer
 * dans des décorateurs class-validator.
 */
export class SoumettreQualiteDto {
  @IsArray()
  criteres!: { cle: string; pointsObtenus: number; commentaire?: string }[];

  @IsOptional()
  @IsBoolean()
  defautCritique?: boolean;
}
