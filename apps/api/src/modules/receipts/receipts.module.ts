import { Module } from "@nestjs/common";
import { RECEIPT_REPOSITORY_PORT } from "./domain/receipt.repository.js";
import { PrismaReceiptRepository } from "./infrastructure/prisma-receipt.repository.js";
import { ReceiptsService } from "./application/receipts.service.js";
import { ReceiptsController } from "./presentation/receipts.controller.js";

@Module({
  controllers: [ReceiptsController],
  providers: [
    PrismaReceiptRepository,
    { provide: RECEIPT_REPOSITORY_PORT, useExisting: PrismaReceiptRepository },
    ReceiptsService,
  ],
})
export class ReceiptsModule {}
