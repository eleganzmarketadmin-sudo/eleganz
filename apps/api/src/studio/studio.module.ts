import { Module } from "@nestjs/common";
import { StudioService } from "./studio.service";
import { StudioController, ShopStudioController } from "./studio.controller";
import { StorageModule } from "../storage/storage.module";

@Module({
  imports: [StorageModule],
  providers: [StudioService],
  controllers: [StudioController, ShopStudioController],
  exports: [StudioService],
})
export class StudioModule {}
