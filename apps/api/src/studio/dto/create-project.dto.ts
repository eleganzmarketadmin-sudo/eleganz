import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class CreateStudioProjectDto {
  @IsString()
  @MinLength(1, { message: "Le nom du projet est requis." })
  @MaxLength(120)
  nom!: string;

  // Brief libre facultatif (§7.A du cahier des charges : "instructions
  // générales ou individuelles") — pas encore exploité par le moteur
  // déterministe de ce premier incrément, mais déjà stocké pour ne pas
  // perdre l'intention de l'utilisateur quand le moteur génératif (§10)
  // sera branché.
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  brief?: string;
}
