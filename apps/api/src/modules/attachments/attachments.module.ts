import { Module } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { AttachmentsFacade } from "./application/attachments.facade.js";
import { AttachmentsService } from "./application/attachments.service.js";
import { STORAGE_PORT } from "./application/storage.port.js";
import { ATTACHMENT_REPOSITORY_PORT } from "./domain/attachment.repository.js";
import { LocalStorageAdapter } from "./infrastructure/local-storage.adapter.js";
import { PrismaAttachmentRepository } from "./infrastructure/prisma-attachment.repository.js";
import { S3StorageAdapter } from "./infrastructure/s3-storage.adapter.js";
import { AttachmentsController } from "./presentation/attachments.controller.js";

@Module({
  imports: [AuditLogsModule],
  controllers: [AttachmentsController],
  providers: [
    {
      provide: STORAGE_PORT,
      useFactory: () => {
        const nodeEnv = process.env["NODE_ENV"] ?? "development";
        const driver =
          process.env["STORAGE_DRIVER"] ??
          (nodeEnv === "production" || nodeEnv === "staging" ? "s3" : "local");
        if (driver === "s3") {
          return new S3StorageAdapter(process.env);
        }
        return new LocalStorageAdapter(process.env);
      },
    },
    {
      provide: ATTACHMENT_REPOSITORY_PORT,
      useClass: PrismaAttachmentRepository,
    },
    AttachmentsService,
    AttachmentsFacade,
  ],
  exports: [AttachmentsFacade],
})
export class AttachmentsModule {}
