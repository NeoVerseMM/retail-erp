import { Inject, Injectable } from "@nestjs/common";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  PERMISSION_REPOSITORY_PORT,
  type PermissionCatalogItem,
  type PermissionRepositoryPort,
} from "../domain/permission.repository.js";

@Injectable()
export class PermissionsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(PERMISSION_REPOSITORY_PORT)
    private readonly permissionRepo: PermissionRepositoryPort,
  ) {}

  async listPermissions(principal: StaffTenantContext): Promise<readonly PermissionCatalogItem[]> {
    return this.unitOfWork.runInTenantTransaction(principal, () => this.permissionRepo.listAll());
  }
}
