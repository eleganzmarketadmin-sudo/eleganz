import { Module } from "@nestjs/common";
import { StudioService } from "./studio.service";
import { StudioProcessingService } from "./studio-processing.service";
import { StudioController, ShopStudioController } from "./studio.controller";
import { StorageModule } from "../storage/storage.module";
import { ShopsModule } from "../shops/shops.module";

// ShopsModule (pas seulement AuthModule) : fournit à la fois JwtAuthGuard
// (via son propre ré-export d'AuthModule — voir shops.module.ts) ET
// ShopMembershipGuard, tous deux utilisés par ShopStudioController
// (studio.controller.ts). Oubli corrigé le 19 déc. 2026 (déploiement
// Railway en échec : "Nest can't resolve dependencies of the JwtAuthGuard
// (?, PrismaService) ... argument JwtService ... not available in the
// StudioModule context" — StorageModule seul ne suffisait pas).
//
// StudioProcessingService (19 déc. 2026, étape 6 "Industrialisation") n'a
// besoin d'aucun guard — c'est un provider pur, déclenché par
// @Interval(...) (ScheduleModule.forRoot() déjà global, voir app.module.ts)
// — mais il doit être dans `providers` pour que Nest l'instancie au
// démarrage (sinon son décorateur @Interval ne s'enregistre jamais).
@Module({
  imports: [StorageModule, ShopsModule],
  providers: [StudioService, StudioProcessingService],
  controllers: [StudioController, ShopStudioController],
  exports: [StudioService],
})
export class StudioModule {}
