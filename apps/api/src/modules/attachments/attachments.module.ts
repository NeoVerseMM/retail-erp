import { Module } from "@nestjs/common";
import { isStrictEnv } from "../../common/infrastructure/config/env.validation.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { AttachmentsFacade } from "./application/attachments.facade.js";
import { AttachmentsService } from "./application/attachments.service.js";
import { STORAGE_PORT } from "./application/storage.port.js";
import { ATTACHMENT_REPOSITORY_PORT } from "./domain/attachment.repository.js";
import { DisabledStorageAdapter } from "./infrastructure/disabled-storage.adapter.js";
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
        const rawDriver = process.env["STORAGE_DRIVER"]?.trim().toLowerCase();
        const isProdLike = isStrictEnv(nodeEnv);
        const hasS3Bucket = (process.env["S3_BUCKET"]?.trim().length ?? 0) > 0;
        const driver =
          rawDriver && rawDriver.length > 0
            ? rawDriver
            : isProdLike
              ? hasS3Bucket
                ? "s3"
                : "disabled"
              : "local";
        if (driver === "s3") {
          return new S3StorageAdapter(process.env);
        }
        if (driver === "disabled") {
          return new DisabledStorageAdapter();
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
