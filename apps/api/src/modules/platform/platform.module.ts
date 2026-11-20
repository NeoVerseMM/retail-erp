import { Module } from "@nestjs/common";
import { PasswordHasherService } from "../../common/infrastructure/security/password-hasher.service.js";
import { PlatformService } from "./application/platform.service.js";
import { PLATFORM_REPOSITORY_PORT } from "./domain/platform.repository.js";
import { PrismaPlatformRepository } from "./infrastructure/prisma-platform.repository.js";
import { PlatformController } from "./presentation/platform.controller.js";

@Module({
  controllers: [PlatformController],
  providers: [
    PasswordHasherService,
    PrismaPlatformRepository,
    { provide: PLATFORM_REPOSITORY_PORT, useExisting: PrismaPlatformRepository },
    PlatformService,
  ],
})
export class PlatformModule {}
