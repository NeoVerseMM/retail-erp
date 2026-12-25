"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Lock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useId, useMemo, useState, type FormEvent } from "react";
import {
  DetailActionSection,
  EmptyState,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { validatePosPinInput } from "@/features/cash/cash-helpers";
import {
  computeEffectiveStaffAccess,
  groupPermissionCodesByDomain,
  isProtectedOwnerRole,
  type RoleItemDto,
  type StaffMemberItemDto,
} from "@/features/users/permission-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { hasMultipleBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
import { appendReturnTo, buildReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { BRANCH_QUERY_KEYS, ROLE_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type BranchItemDto = components["schemas"]["BranchItemDto"];

interface EditableAssignmentRow {
  readonly key: string;
  readonly roleId: string;
  readonly branchId: string;
}

function buildInitialAssignments(
  member: StaffMemberItemDto,
  roles: readonly RoleItemDto[],
): EditableAssignmentRow[] {
  const fallbackRoleId = roles[0]?.id ?? "";
  if (member.roleAssignments.length > 0) {
    return member.roleAssignments.map((assignment, index) => ({
      key: `${assignment.roleId}-${index}`,
      roleId: assignment.roleId,
      branchId: assignment.branchId ?? "",
    }));
  }
  return [{ key: "default-0", roleId: fallbackRoleId, branchId: "" }];
}

function StaffDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function StaffMemberDetailPage() {
  return (
    <Suspense fallback={<StaffDetailFallback />}>
      <StaffMemberDetailContent />
    </Suspense>
  );
}

function StaffAccessFormCard({
  member,
  roles,
  branches,
  callerIsOwner,
  isSelf,
  canWriteUsers,
  canWriteRoles,
  returnTo,
  currentDetailUrl,
  onSaved,
}: {
  readonly member: StaffMemberItemDto;
  readonly roles: readonly RoleItemDto[];
  readonly branches: readonly BranchItemDto[];
  readonly callerIsOwner: boolean;
  readonly isSelf: boolean;
  readonly canWriteUsers: boolean;
  readonly canWriteRoles: boolean;
  readonly returnTo: string;
  readonly currentDetailUrl: string;
  readonly onSaved: (updated: StaffMemberItemDto) => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const formId = useId();
  const formHeadingId = useId();

  const [assignments, setAssignments] = useState<EditableAssignmentRow[]>(() =>
    buildInitialAssignments(member, roles),
  );
  const [isOwner, setIsOwner] = useState(() => member.isOwner);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isTargetOwnerBlocked = member.isOwner && !callerIsOwner;
  const isReadOnly = !canWriteUsers || isSelf || isTargetOwnerBlocked;
  const showBranchScope = hasMultipleBranches(branches);

  const roleById = useMemo(() => new Map(roles.map((role) => [role.id, role])), [roles]);
  const branchLabelById = useMemo(
    () => new Map(branches.map((branch) => [branch.id, `${branch.code} — ${branch.name}`])),
    [branches],
  );

  const effectiveAccess = useMemo(
    () =>
      computeEffectiveStaffAccess(
        assignments.map((row) => ({
          roleId: row.roleId,
          branchId: row.branchId || null,
        })),
        roles,
      ),
    [assignments, roles],
  );
  const groupedEffectiveDomains = useMemo(
    () => groupPermissionCodesByDomain(effectiveAccess.permissionCodes),
    [effectiveAccess.permissionCodes],
  );

  const updateMutation = useMutation({
    mutationFn: async () => {
      const validAssignments = assignments.filter((row) => row.roleId.trim().length > 0);
      if (validAssignments.length === 0) {
        throw new Error(t("users.atLeastOneRoleError"));
      }

      const { data, error } = await apiClient.PATCH("/api/v1/users/{membershipId}", {
        params: { path: { membershipId: member.membershipId } },
        body: {
          roleAssignments: validAssignments.map((row) => ({
            roleId: row.roleId,
            branchId: row.branchId ? row.branchId : null,
          })),
          ...(callerIsOwner && !isSelf ? { isOwner } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("users.unableUpdateAccessError")));
      }
      return data;
    },
    onSuccess: async (updated) => {
      setSubmitError(null);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      await queryClient.invalidateQueries({ queryKey: ["staff-member-detail"] });
      onSaved(updated);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : t("users.unableUpdateAccessError"));
    },
  });

  function handleAddRow(): void {
    const defaultRoleId = roles[0]?.id ?? "";
    setAssignments((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${prev.length}`,
        roleId: defaultRoleId,
        branchId: "",
      },
    ]);
  }

  function handleRemoveRow(key: string): void {
    setAssignments((prev) => (prev.length > 1 ? prev.filter((row) => row.key !== key) : prev));
  }

  function handleRowChange(
    key: string,
    patch: Partial<Pick<EditableAssignmentRow, "roleId" | "branchId">>,
  ): void {
    setAssignments((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (isReadOnly) {
      return;
    }
    setSubmitError(null);
    updateMutation.mutate();
  }

  const customizablePrimaryRole = useMemo(() => {
    const firstRoleId = assignments[0]?.roleId;
    if (!firstRoleId) {
      return null;
    }
    const role = roleById.get(firstRoleId) ?? null;
    if (!role || isProtectedOwnerRole(role)) {
      return null;
    }
    return role;
  }, [assignments, roleById]);

  const title = `${isReadOnly ? t("staffPermissions.staffAccessViewTitle") : t("staffPermissions.staffAccessEditTitle")} — ${member.fullName}`;

  return (
    <Card variant="form">
      <CardHeader className="pb-2">
        <CardTitle>{t("staffPermissions.roleAssignmentsLegend")}</CardTitle>
        <CardDescription>{t("staffPermissions.staffAccessDesc")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          id={formId}
          aria-labelledby={formHeadingId}
          onSubmit={handleSubmit}
          className="space-y-4"
        >
          <h3 id={formHeadingId} className="sr-only">
            {title}
          </h3>

          {isSelf ? (
            <Alert>
              <Lock className="size-4" aria-hidden="true" />
              <AlertTitle>{t("staffPermissions.protectedLabel")}</AlertTitle>
              <AlertDescription>{t("staffPermissions.selfPrivilegeLockedAlert")}</AlertDescription>
            </Alert>
          ) : isTargetOwnerBlocked ? (
            <Alert>
              <Lock className="size-4" aria-hidden="true" />
              <AlertTitle>{t("staffPermissions.protectedLabel")}</AlertTitle>
              <AlertDescription>{t("staffPermissions.ownerProtectedAlert")}</AlertDescription>
            </Alert>
          ) : !canWriteUsers ? (
            <Alert>
              <ShieldCheck className="size-4" aria-hidden="true" />
              <AlertTitle>{t("staffPermissions.viewAccess")}</AlertTitle>
              <AlertDescription>{t("staffPermissions.readOnlyAccessAlert")}</AlertDescription>
            </Alert>
          ) : null}

          {submitError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("users.unableUpdateAccessTitle")}</AlertTitle>
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          ) : null}

          <fieldset className="space-y-3">
            <legend className="sr-only">{t("staffPermissions.roleAssignmentsLegend")}</legend>

            <div className="space-y-2.5">
              {assignments.map((row, index) => {
                const roleSelectId = `staff-access-role-${index}`;
                const branchSelectId = `staff-access-branch-${index}`;
                return (
                  <div
                    key={row.key}
                    className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <div className={showBranchScope ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
                      <div className="min-w-0 space-y-1">
                        <Label htmlFor={roleSelectId}>{t("table.role")}</Label>
                        <Select
                          id={roleSelectId}
                          name={`roleAssignments[${index}].roleId`}
                          disabled={isReadOnly}
                          value={row.roleId}
                          onChange={(event) =>
                            handleRowChange(row.key, { roleId: event.target.value })
                          }
                        >
                          {roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name} ({t("staffPermissions.maxDiscountPrefix")}{" "}
                              {role.maxDiscountPercent}%)
                            </option>
                          ))}
                        </Select>
                      </div>

                      {showBranchScope ? (
                        <div className="min-w-0 space-y-1">
                          <Label htmlFor={branchSelectId}>
                            {t("staffPermissions.roleAssignmentBranchLabel")}
                          </Label>
                          <Select
                            id={branchSelectId}
                            name={`roleAssignments[${index}].branchId`}
                            disabled={isReadOnly}
                            value={row.branchId}
                            onChange={(event) =>
                              handleRowChange(row.key, { branchId: event.target.value })
                            }
                          >
                            <option value="">
                              {t("staffPermissions.allTenantBranchesOption")}
                            </option>
                            {branches.map((branch) => (
                              <option key={branch.id} value={branch.id}>
                                {branch.code} — {branch.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                      ) : null}
                    </div>

                    {!isReadOnly && assignments.length > 1 ? (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRemoveRow(row.key)}
                          className="gap-1.5 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          <span>{t("actions.remove")}</span>
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {!isReadOnly ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAddRow}
                className="gap-1.5"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>{t("staffPermissions.addAssignment")}</span>
              </Button>
            ) : null}
          </fieldset>

          {callerIsOwner && !isSelf ? (
            <div className="erp-surface-subtle rounded-[var(--radius-md)] p-3">
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id="staff-access-is-owner"
                  name="isOwner"
                  className="mt-2.5"
                  disabled={isReadOnly}
                  checked={isOwner}
                  aria-describedby="staff-access-owner-hint"
                  onChange={(event) => setIsOwner(event.target.checked)}
                />
                <div>
                  <label
                    htmlFor="staff-access-is-owner"
                    className="erp-type-body-strong inline-flex min-h-[44px] cursor-pointer items-center"
                  >
                    {t("staffPermissions.ownerPrivilegeCheckbox")}
                  </label>
                  <p id="staff-access-owner-hint" className="erp-type-helper-text">
                    {t("staffPermissions.ownerPrivilegeHint")}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <section
            data-testid="staff-effective-access-preview"
            className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="erp-type-label">{t("staffPermissions.effectiveAccessTitle")}</h4>
              <span className="erp-type-label text-[var(--text-primary)] tabular-nums">
                {effectiveAccess.permissionCodes.length}{" "}
                {t("staffPermissions.permissionCountSuffix")} ·{" "}
                {t("staffPermissions.maxDiscountPrefix")} {effectiveAccess.maxDiscountPercent}%
              </span>
            </div>

            <p className="erp-type-caption text-[var(--text-secondary)]">
              {effectiveAccess.isTenantWide
                ? t("filters.allBranches")
                : `${t("staffPermissions.effectiveScopeRestrictedPrefix")} ${effectiveAccess.branchIds
                    .map((id) => branchLabelById.get(id) ?? id)
                    .join(", ")}`}
            </p>

            {groupedEffectiveDomains.length === 0 ? (
              <p className="erp-type-helper-text">{t("staffPermissions.noMatchingPermissions")}</p>
            ) : (
              <div className="space-y-2.5">
                {groupedEffectiveDomains.map((group) => (
                  <div
                    key={group.key}
                    className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="erp-type-label min-w-0">
                        {t(`staffPermissions.domainGroups.${group.key}`)}
                      </span>
                      <span className="erp-type-caption font-medium">{group.codes.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {group.codes.map((code) => (
                        <span
                          key={code}
                          className="erp-type-caption rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[var(--text-secondary)]"
                        >
                          {code}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {canWriteRoles && customizablePrimaryRole ? (
              <div className="pt-1">
                <Button asChild type="button" size="sm" variant="outline">
                  <Link
                    href={appendReturnTo(
                      `/admin/users/roles/${customizablePrimaryRole.id}`,
                      currentDetailUrl,
                    )}
                  >
                    {t("staffPermissions.customizeRolePrefix")} &ldquo;
                    {customizablePrimaryRole.name}&rdquo;
                  </Link>
                </Button>
              </div>
            ) : null}
          </section>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
            <Button asChild type="button" variant="outline" size="sm">
              <Link href={returnTo}>{isReadOnly ? t("common.close") : t("common.cancel")}</Link>
            </Button>
            {!isReadOnly ? (
              <Button
                type="submit"
                size="sm"
                data-testid="staff-access-submit"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending
                  ? t("staffPermissions.savingAccess")
                  : t("staffPermissions.saveAccessButton")}
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function StaffPosPinAdminSection({
  member,
  isSelf,
}: {
  readonly member: StaffMemberItemDto;
  readonly isSelf: boolean;
}) {
  const { t, locale } = useI18n();
  const { pushToast } = useToast();
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const setPinMutation = useMutation({
    mutationFn: async (pin: string) => {
      const { data, error } = await apiClient.PUT("/api/v1/users/{membershipId}/pos-pin", {
        params: { path: { membershipId: member.membershipId } },
        body: { pin },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("users.setPinError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setPinInput("");
      setPinError(null);
      pushToast({
        title: t("users.pinUpdatedToast", { name: member.fullName }),
        description: t("users.pinUpdatedNotice", {
          dateTime: formatDisplayDateTime(res.pinSetAt, locale),
        }),
        variant: "success",
      });
    },
    onError: (err) => {
      setPinError(err instanceof Error ? err.message : t("errors.unableUpdatePosPin"));
    },
  });

  const disablePinMutation = useMutation({
    mutationFn: async () => {
      const { error } = await apiClient.DELETE("/api/v1/users/{membershipId}/pos-pin", {
        params: { path: { membershipId: member.membershipId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("users.disablePinError")));
      }
    },
    onSuccess: () => {
      setPinInput("");
      setPinError(null);
      pushToast({
        title: t("users.pinDisabledToast", { name: member.fullName }),
        description: t("users.pinDisabledNotice"),
        variant: "info",
      });
    },
    onError: (err) => {
      setPinError(err instanceof Error ? err.message : t("users.disablePinError"));
    },
  });

  return (
    <Card data-testid="staff-pos-pin-admin-section">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
          <span>{t("users.posPinManagementTitle")}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isSelf ? (
          <p className="erp-type-helper-text">{t("users.posPinSelfHint")}</p>
        ) : (
          <>
            {pinError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("users.pinErrorTitle")}</AlertTitle>
                <AlertDescription>{pinError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <div className="min-w-[min(100%,160px)] flex-1 space-y-1">
                <Label htmlFor={`staff-pin-${member.membershipId}`}>{t("users.newPinLabel")}</Label>
                <Input
                  id={`staff-pin-${member.membershipId}`}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  minLength={6}
                  maxLength={8}
                  placeholder={t("users.newPinPlaceholder")}
                  value={pinInput}
                  onChange={(event) => {
                    setPinError(null);
                    setPinInput(event.target.value.replace(/\D/g, "").slice(0, 8));
                  }}
                  className="font-mono"
                />
              </div>

              <Button
                type="button"
                size="sm"
                data-testid="staff-set-pin-button"
                disabled={setPinMutation.isPending || disablePinMutation.isPending}
                onClick={() => {
                  if (!validatePosPinInput(pinInput)) {
                    setPinError(t("users.invalidPinError"));
                    return;
                  }
                  setPinMutation.mutate(pinInput);
                }}
              >
                {setPinMutation.isPending ? t("actions.saving") : t("users.setResetPinButton")}
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="staff-disable-pin-button"
                disabled={setPinMutation.isPending || disablePinMutation.isPending}
                onClick={() => disablePinMutation.mutate()}
                className="text-[var(--status-danger-fg)]"
              >
                {disablePinMutation.isPending
                  ? t("users.disablingPinButton")
                  : t("users.disablePinButton")}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function StaffPasswordResetAdminSection({
  member,
  isSelf,
}: {
  readonly member: StaffMemberItemDto;
  readonly isSelf: boolean;
}) {
  const { t } = useI18n();
  const { pushToast } = useToast();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const resetPasswordMutation = useMutation({
    mutationFn: async (password: string) => {
      const { data, error } = await apiClient.PUT("/api/v1/users/{membershipId}/password", {
        params: { path: { membershipId: member.membershipId } },
        body: { newPassword: password },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("users.passwordResetError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError(null);
      pushToast({
        title: t("users.passwordResetToast", {
          name: member.fullName,
          count: res.revokedSessionsCount,
        }),
        variant: "success",
      });
    },
    onError: (err) => {
      setPasswordError(err instanceof Error ? err.message : t("users.passwordResetError"));
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword.length < 10) {
      setPasswordError(t("users.passwordTooShortError"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t("users.passwordMismatchError"));
      return;
    }
    setPasswordError(null);
    resetPasswordMutation.mutate(newPassword);
  }

  return (
    <Card data-testid="staff-password-reset-admin-section">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
          <span>{t("users.passwordResetManagementTitle")}</span>
        </CardTitle>
        {!isSelf ? <CardDescription>{t("users.passwordResetDesc")}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {isSelf ? (
          <p className="erp-type-helper-text">{t("users.passwordResetSelfHint")}</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {passwordError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("users.passwordResetErrorTitle")}</AlertTitle>
                <AlertDescription>{passwordError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor={`staff-new-password-${member.membershipId}`}>
                {t("users.newPasswordLabel")}
              </Label>
              <Input
                id={`staff-new-password-${member.membershipId}`}
                type="password"
                autoComplete="new-password"
                minLength={10}
                maxLength={128}
                placeholder={t("users.newPasswordPlaceholder")}
                value={newPassword}
                onChange={(event) => {
                  setPasswordError(null);
                  setNewPassword(event.target.value);
                }}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor={`staff-confirm-password-${member.membershipId}`}>
                {t("users.confirmNewPasswordLabel")}
              </Label>
              <Input
                id={`staff-confirm-password-${member.membershipId}`}
                type="password"
                autoComplete="new-password"
                minLength={10}
                maxLength={128}
                placeholder={t("users.newPasswordPlaceholder")}
                value={confirmPassword}
                onChange={(event) => {
                  setPasswordError(null);
                  setConfirmPassword(event.target.value);
                }}
              />
            </div>

            <Button
              type="submit"
              size="sm"
              data-testid="staff-reset-password-button"
              disabled={resetPasswordMutation.isPending}
            >
              {resetPasswordMutation.isPending
                ? t("users.resettingPasswordButton")
                : t("users.resetPasswordButton")}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function StaffMemberDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const rawId = params?.id;
  const membershipId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const searchHint = searchParams.get("search")?.trim() ?? "";
  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/users");
  const currentDetailUrl = buildReturnTo(`/admin/users/${membershipId}`, searchParams.toString());

  const canReadUsers = hasPermission("users.read");
  const canWriteUsers = hasPermission("users.write");
  const canReadRoles = hasPermission("roles.read");
  const canWriteRoles = hasPermission("roles.write");
  const canReadBranches = hasPermission("branches.read");

  const activeTenantId = session?.tenant?.id;
  const activeMembership = session?.memberships.find((m) => m.tenantId === activeTenantId);
  const callerIsOwner = Boolean(activeMembership?.isOwner);
  const currentUserId = session?.user.id ?? "";

  const [statusError, setStatusError] = useState<string | null>(null);

  const memberQuery = useQuery({
    queryKey: ["staff-member-detail", membershipId, searchHint],
    enabled: canReadUsers && Boolean(membershipId),
    queryFn: async (): Promise<StaffMemberItemDto | null> => {
      if (searchHint) {
        const { data, error } = await apiClient.GET("/api/v1/users", {
          params: { query: { page: 1, limit: 100, sortOrder: "asc", search: searchHint } },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, t("users.loadMembersError")));
        }
        const matched = data.data.find((m) => m.membershipId === membershipId);
        if (matched) {
          return matched;
        }
      }

      let currentPage = 1;
      let totalPages = 1;
      while (currentPage <= totalPages && currentPage <= 10) {
        const { data, error } = await apiClient.GET("/api/v1/users", {
          params: { query: { page: currentPage, limit: 100, sortOrder: "asc" } },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, t("users.loadMembersError")));
        }
        const matched = data.data.find((m) => m.membershipId === membershipId);
        if (matched) {
          return matched;
        }
        totalPages = data.meta.totalPages;
        currentPage += 1;
      }
      return null;
    },
  });

  const rolesQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.list,
    enabled: canReadUsers && canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/roles");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadRoles")));
      }
      return data;
    },
  });

  const branchesQuery = useQuery({
    queryKey: BRANCH_QUERY_KEYS.options,
    enabled: canReadUsers && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data.data;
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async (input: {
      readonly membershipId: string;
      readonly nextStatus: "ACTIVE" | "SUSPENDED";
    }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/users/{membershipId}", {
        params: { path: { membershipId: input.membershipId } },
        body: { status: input.nextStatus },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("users.updateStatusError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setStatusError(null);
      pushToast({
        title: t("users.statusUpdatedToast", {
          email: updated.email,
          status: localizeStatus(updated.status),
        }),
        variant: "info",
      });
      void memberQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err) => {
      setStatusError(err instanceof Error ? err.message : t("users.updateStatusError"));
    },
  });

  const member = memberQuery.data ?? null;
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const branches = useMemo(() => branchesQuery.data ?? [], [branchesQuery.data]);

  const breadcrumbs = [
    { label: t("pages.users.title"), href: returnTo },
    { label: member ? member.fullName : t("detailNav.staffDetails") },
  ];

  if (!canReadUsers) {
    return (
      <div className="space-y-3" data-testid="staff-access-page">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("detailNav.staffDetails")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="users.read" />
      </div>
    );
  }

  const isSelf = Boolean(member && member.userId === currentUserId);
  const isTargetOwnerBlocked = Boolean(member?.isOwner && !callerIsOwner);
  const canToggleStatus = Boolean(member && canWriteUsers && !isSelf && !member.isOwner);

  return (
    <div className="space-y-3" data-testid="staff-access-page">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={member ? member.fullName : t("detailNav.staffDetails")}
        subtitle={member ? member.email : undefined}
        badge={
          member ? (
            <>
              <StatusBadge status={member.status} size="md" />
              {member.isOwner ? <StatusBadge status="INFO" label={t("users.ownerTag")} /> : null}
            </>
          ) : undefined
        }
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
        breadcrumbs={breadcrumbs}
      />

      {statusError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
          <AlertDescription>{statusError}</AlertDescription>
        </Alert>
      ) : null}

      {memberQuery.isLoading || (canReadRoles && rolesQuery.isLoading) ? (
        <TableSkeleton rows={6} columns={3} label={t("detailNav.loadingRecord")} />
      ) : memberQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{memberQuery.error.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !member ? (
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <StaffAccessFormCard
              key={`${member.membershipId}:${member.updatedAt}`}
              member={member}
              roles={roles}
              branches={branches}
              callerIsOwner={callerIsOwner}
              isSelf={isSelf}
              canWriteUsers={canWriteUsers}
              canWriteRoles={canWriteRoles}
              returnTo={returnTo}
              currentDetailUrl={currentDetailUrl}
              onSaved={(updated) => {
                pushToast({
                  title: t("users.accessUpdatedToast", { name: updated.fullName }),
                  variant: "success",
                });
                void memberQuery.refetch();
              }}
            />
          </div>

          <div className="space-y-4 lg:col-span-4">
            {canToggleStatus ? (
              <DetailActionSection title={t("detailNav.quickActions")}>
                {member.status === "ACTIVE" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={t("users.suspendMemberAria", { name: member.fullName })}
                    disabled={updateStatusMutation.isPending}
                    onClick={() =>
                      updateStatusMutation.mutate({
                        membershipId: member.membershipId,
                        nextStatus: "SUSPENDED",
                      })
                    }
                  >
                    {t("users.suspendButton")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={t("users.activateMemberAria", { name: member.fullName })}
                    disabled={updateStatusMutation.isPending}
                    onClick={() =>
                      updateStatusMutation.mutate({
                        membershipId: member.membershipId,
                        nextStatus: "ACTIVE",
                      })
                    }
                  >
                    {t("actions.activate")}
                  </Button>
                )}
              </DetailActionSection>
            ) : null}

            {canWriteUsers && member.status === "ACTIVE" && !isTargetOwnerBlocked ? (
              <>
                <StaffPosPinAdminSection member={member} isSelf={isSelf} />
                <StaffPasswordResetAdminSection member={member} isSelf={isSelf} />
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
