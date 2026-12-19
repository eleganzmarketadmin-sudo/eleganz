import { IsString, MaxLength, MinLength } from "class-validator";

/**
 * Message libre envoyé au directeur artistique conversationnel (§11 :
 * "Conversation avec le directeur artistique") — voir directeur-artistique.ts
 * pour le traitement réel (appel API, catalogue d'actions proposables).
 */
export class EnvoyerMessageDirecteurDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;
}
