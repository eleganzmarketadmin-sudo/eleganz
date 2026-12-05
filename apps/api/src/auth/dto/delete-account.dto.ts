import { IsString } from "class-validator";

// Suppression de compte en libre-service (5 déc. 2026, préparation lancement
// stores) — même précaution que ChangePasswordDto : un geste destructeur et
// irréversible ne doit pas suffire avec un seul jeton encore valide (session
// restée ouverte sur un appareil partagé, par exemple), le mot de passe
// actuel doit être revérifié.
export class DeleteAccountDto {
  @IsString()
  password!: string;
}
