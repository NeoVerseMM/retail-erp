import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type {
  PermissionCatalogItem,
  PermissionRepositoryPort,
} from "../domain/permission.repository.js";

@Injectable()
export class PrismaPermissionRepository implements PermissionRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listAll(): Promise<readonly PermissionCatalogItem[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.permission.findMany({
      orderBy: [{ module: "asc" }, { code: "asc" }],
    });
  }
}
