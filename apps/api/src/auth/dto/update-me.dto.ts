import { IsEmail, IsEnum, IsOptional, IsString, MaxLength } from "class-validator";
import { ThemeAccent } from "@eleganz/database";

// Mise à jour du profil personnel du compte connecté (demande du 16 oct.
// 2026, point 2 : le numéro de téléphone doit être visible et modifiable
// dans le profil de chaque type d'utilisateur). Volontairement limité à
// l'identité du compte — jamais le rôle, jamais le mot de passe (un
// changement de mot de passe mériterait sa propre vérification, hors
// périmètre de cette demande).
//
// 30 nov. 2026 : `themeAccent` s'ajoute ici plutôt que dans un nouveau DTO —
// c'est une préférence personnelle comme les champs ci-dessus (peu importe
// le rôle du compte), volontairement persistée côté serveur pour suivre la
// personne sur tous ses appareils (contrairement au mode clair/sombre de
// ThemeToggle.tsx, resté local au navigateur par choix de design).
export class UpdateMeDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsEnum(ThemeAccent)
  themeAccent?: ThemeAccent;
}
