import { Reflector } from "@nestjs/core";
import { describe, expect, it } from "vitest";
import {
  REQUIRED_AUDIENCE_KEY,
  REQUIRED_PERMISSIONS_KEY,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { PermissionGuard } from "../../../common/presentation/guards/permission.guard.js";
import { SettingsController } from "./settings.controller.js";

describe("SettingsController RBAC metadata", () => {
  it("allows all authenticated STAFF (including Cashiers without settings.read) to GET /settings/shop-profile while requiring settings.write on PATCH", () => {
    const reflector = new Reflector();
    const permissionGuard = new PermissionGuard(reflector);

    const getHandler = SettingsController.prototype.getShopProfile;
    const patchHandler = SettingsController.prototype.updateShopProfile;

    expect(
      reflector.getAllAndOverride(REQUIRED_AUDIENCE_KEY, [getHandler, SettingsController]),
    ).toEqual(["STAFF"]);
    expect(
      reflector.getAllAndOverride(REQUIRED_PERMISSIONS_KEY, [getHandler, SettingsController]),
    ).toBeUndefined();
    expect(
      reflector.getAllAndOverride(REQUIRED_PERMISSIONS_KEY, [patchHandler, SettingsController]),
    ).toEqual(["settings.write"]);

    const cashierContext = {
      getHandler: () => getHandler,
      getClass: () => SettingsController,
      switchToHttp: () => ({
        getRequest: () => ({
          principal: {
            actorType: "STAFF",
            audience: "retail-erp:staff",
            tenantId: "t1",
            actorId: "u1",
            membershipId: "m1",
            permissions: ["sales.pos"],
            requestId: "r1",
          },
        }),
      }),
    };
    expect(permissionGuard.canActivate(cashierContext as never)).toBe(true);

    const cashierPatchContext = {
      ...cashierContext,
      getHandler: () => patchHandler,
    };
    expect(() => permissionGuard.canActivate(cashierPatchContext as never)).toThrowError(
      /Missing required permission/,
    );
  });
});
