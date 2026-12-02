"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Lock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { DetailActionSection, StatusBadge } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { validatePosPinInput } from "@/features/cash/cash-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { hasMultipleBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
import { useToast } from "@/providers/toast-provider";
import {
  computeEffectiveStaffAccess,
  groupPermissionCodesByDomain,
  isProtectedOwnerRole,
  type RoleItemDto,
  type StaffMemberItemDto,
} from "./permission-helpers";

type BranchItemDto = components["schemas"]["BranchItemDto"];

interface EditableAssignmentRow {
  readonly key: string;
  readonly roleId: string;
  readonly branchId: string;
}

interface StaffAccessDrawerProps {
  readonly open: boolean;
  readonly member: StaffMemberItemDto | null;
  readonly roles: readonly RoleItemDto[];
  readonly branches: readonly BranchItemDto[];
  readonly callerIsOwner: boolean;
  readonly isSelf: boolean;
  readonly canWriteUsers: boolean;
  readonly canWriteRoles: boolean;
  readonly onClose: () => void;
  readonly onCustomizeRole?: (role: RoleItemDto) => void;
  readonly onToggleStatus?: (
    member: StaffMemberItemDto,
    nextStatus: "ACTIVE" | "SUSPENDED",
  ) => void;
  readonly statusMutationPending?: boolean;
  readonly onSaved: (updated: StaffMemberItemDto) => void;
}

interface StaffAccessFormProps {
  readonly formId: string;
  readonly member: StaffMemberItemDto;
  readonly roles: readonly RoleItemDto[];
  readonly branches: readonly BranchItemDto[];
  readonly callerIsOwner: boolean;
  readonly isSelf: boolean;
  readonly canWriteUsers: boolean;
  readonly canWriteRoles: boolean;
  readonly onPendingChange: (pending: boolean) => void;
  readonly onCustomizeRole?: (role: RoleItemDto) => void;
  readonly onSaved: (updated: StaffMemberItemDto) => void;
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

function StaffAccessForm({
  formId,
  member,
  roles,
  branches,
  callerIsOwner,
  isSelf,
  canWriteUsers,
  canWriteRoles,
  onPendingChange,
  onCustomizeRole,
  onSaved,
}: StaffAccessFormProps) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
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
      onSaved(updated);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : t("users.unableUpdateAccessError"));
    },
  });

  useEffect(() => {
    onPendingChange(updateMutation.isPending);
    return () => onPendingChange(false);
  }, [onPendingChange, updateMutation.isPending]);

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
    <form id={formId} aria-labelledby={formHeadingId} onSubmit={handleSubmit} className="space-y-4">
      <h3 id={formHeadingId} className="sr-only">
        {title}
      </h3>

      <div className="erp-surface-subtle rounded-[var(--radius-md)] px-3 py-2 text-xs">
        <p className="font-semibold text-[var(--text-primary)]">{member.fullName}</p>
        <p className="font-mono text-[var(--text-muted)]">{member.email}</p>
      </div>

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

      <fieldset className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
        <legend className="text-xs font-semibold text-[var(--text-muted)]">
          {t("staffPermissions.roleAssignmentsLegend")}
        </legend>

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
                      onChange={(event) => handleRowChange(row.key, { roleId: event.target.value })}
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
                        <option value="">{t("staffPermissions.allTenantBranchesOption")}</option>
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
                className="inline-flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-[var(--text-primary)]"
              >
                {t("staffPermissions.ownerPrivilegeCheckbox")}
              </label>
              <p id="staff-access-owner-hint" className="text-xs text-[var(--text-muted)]">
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
          <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
            {t("staffPermissions.effectiveAccessTitle")}
          </h4>
          <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
            {effectiveAccess.permissionCodes.length} {t("staffPermissions.permissionCountSuffix")} ·{" "}
            {t("staffPermissions.maxDiscountPrefix")} {effectiveAccess.maxDiscountPercent}%
          </span>
        </div>

        <p className="text-xs text-[var(--text-secondary)]">
          {effectiveAccess.isTenantWide
            ? t("filters.allBranches")
            : `${t("staffPermissions.effectiveScopeRestrictedPrefix")} ${effectiveAccess.branchIds
                .map((id) => branchLabelById.get(id) ?? id)
                .join(", ")}`}
        </p>

        {groupedEffectiveDomains.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            {t("staffPermissions.noMatchingPermissions")}
          </p>
        ) : (
          <div className="space-y-2.5">
            {groupedEffectiveDomains.map((group) => (
              <div
                key={group.key}
                className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    {t(`staffPermissions.domainGroups.${group.key}`)}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                    {group.codes.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {group.codes.map((code) => (
                    <span
                      key={code}
                      className="rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {canWriteRoles && customizablePrimaryRole && onCustomizeRole ? (
          <div className="pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onCustomizeRole(customizablePrimaryRole)}
            >
              {t("staffPermissions.customizeRolePrefix")} &ldquo;{customizablePrimaryRole.name}
              &rdquo;
            </Button>
          </div>
        ) : null}
      </section>
    </form>
  );
}

export function StaffAccessDrawer({
  open,
  member,
  roles,
  branches,
  callerIsOwner,
  isSelf,
  canWriteUsers,
  canWriteRoles,
  onClose,
  onCustomizeRole,
  onToggleStatus,
  statusMutationPending = false,
  onSaved,
}: StaffAccessDrawerProps) {
  const { t, localizeStatus } = useI18n();
  const formId = useId();
  const [isSaving, setIsSaving] = useState(false);

  const isTargetOwnerBlocked = Boolean(member?.isOwner && !callerIsOwner);
  const isReadOnly = !canWriteUsers || isSelf || isTargetOwnerBlocked;
  const canToggleStatus = Boolean(
    member && canWriteUsers && !isSelf && !member.isOwner && onToggleStatus,
  );
  const title = member
    ? `${isReadOnly ? t("staffPermissions.staffAccessViewTitle") : t("staffPermissions.staffAccessEditTitle")} — ${member.fullName}`
    : t("staffPermissions.staffAccessEditTitle");

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={title}
      description={t("staffPermissions.staffAccessDesc")}
      size="md"
      testId="staff-access-drawer"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {isReadOnly ? t("common.close") : t("common.cancel")}
          </Button>
          {!isReadOnly ? (
            <Button
              type="submit"
              size="sm"
              form={formId}
              data-testid="staff-access-submit"
              disabled={isSaving}
            >
              {isSaving
                ? t("staffPermissions.savingAccess")
                : t("staffPermissions.saveAccessButton")}
            </Button>
          ) : null}
        </div>
      }
    >
      {open && member ? (
        <div className="space-y-4">
          {canToggleStatus && onToggleStatus ? (
            <DetailActionSection title={t("table.actions")}>
              <StatusBadge status={member.status} label={localizeStatus(member.status)} />
              {member.status === "ACTIVE" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={t("users.suspendMemberAria", { name: member.fullName })}
                  disabled={statusMutationPending}
                  onClick={() => onToggleStatus(member, "SUSPENDED")}
                >
                  {t("users.suspendButton")}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={t("users.activateMemberAria", { name: member.fullName })}
                  disabled={statusMutationPending}
                  onClick={() => onToggleStatus(member, "ACTIVE")}
                >
                  {t("actions.activate")}
                </Button>
              )}
            </DetailActionSection>
          ) : null}
          <StaffAccessForm
            key={`${member.membershipId}:${member.updatedAt}`}
            formId={formId}
            member={member}
            roles={roles}
            branches={branches}
            callerIsOwner={callerIsOwner}
            isSelf={isSelf}
            canWriteUsers={canWriteUsers}
            canWriteRoles={canWriteRoles}
            onPendingChange={setIsSaving}
            onCustomizeRole={onCustomizeRole}
            onSaved={onSaved}
          />
          {canWriteUsers && member.status === "ACTIVE" && !isTargetOwnerBlocked ? (
            <StaffPosPinAdminSection member={member} isSelf={isSelf} />
          ) : null}
        </div>
      ) : null}
    </SlideOverDrawer>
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
  const [pinNotice, setPinNotice] = useState<string | null>(null);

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
      const msg = t("users.pinUpdatedNotice", {
        dateTime: formatDisplayDateTime(res.pinSetAt, locale),
      });
      setPinNotice(msg);
      pushToast({
        title: t("users.pinUpdatedToast", { name: member.fullName }),
        variant: "success",
      });
    },
    onError: (err) => {
      setPinNotice(null);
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
      setPinNotice(t("users.pinDisabledNotice"));
      pushToast({
        title: t("users.pinDisabledToast", { name: member.fullName }),
        variant: "info",
      });
    },
    onError: (err) => {
      setPinNotice(null);
      setPinError(err instanceof Error ? err.message : t("users.disablePinError"));
    },
  });

  return (
    <section
      data-testid="staff-pos-pin-admin-section"
      className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3.5"
    >
      <div className="flex items-center gap-2">
        <KeyRound className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
        <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
          {t("users.posPinManagementTitle")}
        </h4>
      </div>

      {isSelf ? (
        <p className="text-xs text-[var(--text-muted)]">{t("users.posPinSelfHint")}</p>
      ) : (
        <>
          {pinError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("users.pinErrorTitle")}</AlertTitle>
              <AlertDescription>{pinError}</AlertDescription>
            </Alert>
          ) : null}

          {pinNotice ? (
            <Alert role="status">
              <AlertTitle>{t("users.pinUpdatedTitle")}</AlertTitle>
              <AlertDescription>{pinNotice}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[160px] flex-1 space-y-1">
              <Label htmlFor={`staff-pin-${member.membershipId}`} className="text-xs">
                {t("users.newPinLabel")}
              </Label>
              <Input
                id={`staff-pin-${member.membershipId}`}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                minLength={4}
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
    </section>
  );
}
