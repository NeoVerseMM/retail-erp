"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useId, useMemo, useState, type FormEvent } from "react";
import { SELECT_FIELD_CLASSNAME } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import {
  computeEffectiveStaffAccess,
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
  readonly onSaved: (updated: StaffMemberItemDto) => void;
}

interface StaffAccessFormProps {
  readonly member: StaffMemberItemDto;
  readonly roles: readonly RoleItemDto[];
  readonly branches: readonly BranchItemDto[];
  readonly callerIsOwner: boolean;
  readonly isSelf: boolean;
  readonly canWriteUsers: boolean;
  readonly canWriteRoles: boolean;
  readonly onClose: () => void;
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
  member,
  roles,
  branches,
  callerIsOwner,
  isSelf,
  canWriteUsers,
  canWriteRoles,
  onClose,
  onCustomizeRole,
  onSaved,
}: StaffAccessFormProps) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const sp = t.staffPermissions;
  const formHeadingId = useId();

  const [assignments, setAssignments] = useState<EditableAssignmentRow[]>(() =>
    buildInitialAssignments(member, roles),
  );
  const [isOwner, setIsOwner] = useState(() => member.isOwner);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isTargetOwnerBlocked = member.isOwner && !callerIsOwner;
  const isReadOnly = !canWriteUsers || isSelf || isTargetOwnerBlocked;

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

  const updateMutation = useMutation({
    mutationFn: async () => {
      const validAssignments = assignments.filter((row) => row.roleId.trim().length > 0);
      if (validAssignments.length === 0) {
        throw new Error("At least one role assignment is required.");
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
        throw new Error(extractApiErrorMessage(error, "Unable to update staff access."));
      }
      return data;
    },
    onSuccess: async (updated) => {
      setSubmitError(null);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onSaved(updated);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : "Unable to update staff access.");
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
    setAssignments((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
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

  const title = `${isReadOnly ? sp.staffAccessViewTitle : sp.staffAccessEditTitle} — ${member.fullName}`;

  return (
    <form aria-labelledby={formHeadingId} onSubmit={handleSubmit} className="space-y-5">
      <h3 id={formHeadingId} className="sr-only">
        {title}
      </h3>

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900">
        <p className="font-semibold text-slate-900 dark:text-slate-100">{member.fullName}</p>
        <p className="font-mono text-slate-500 dark:text-slate-400">{member.email}</p>
      </div>

      {isSelf ? (
        <Alert>
          <Lock className="size-4" aria-hidden="true" />
          <AlertTitle>{sp.protectedLabel}</AlertTitle>
          <AlertDescription>{sp.selfPrivilegeLockedAlert}</AlertDescription>
        </Alert>
      ) : isTargetOwnerBlocked ? (
        <Alert>
          <Lock className="size-4" aria-hidden="true" />
          <AlertTitle>{sp.protectedLabel}</AlertTitle>
          <AlertDescription>{sp.ownerProtectedAlert}</AlertDescription>
        </Alert>
      ) : !canWriteUsers ? (
        <Alert>
          <ShieldCheck className="size-4" aria-hidden="true" />
          <AlertTitle>{sp.viewAccess}</AlertTitle>
          <AlertDescription>{sp.readOnlyAccessAlert}</AlertDescription>
        </Alert>
      ) : null}

      {submitError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Unable to update access</AlertTitle>
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      ) : null}

      <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3.5 dark:border-slate-700">
        <legend className="px-1 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
          {sp.roleAssignmentsLegend}
        </legend>

        <div className="space-y-3">
          {assignments.map((row, index) => {
            const roleSelectId = `staff-access-role-${index}`;
            const branchSelectId = `staff-access-branch-${index}`;
            return (
              <div
                key={row.key}
                className="space-y-2.5 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor={roleSelectId}>{sp.roleAssignmentRoleLabel}</Label>
                    <select
                      id={roleSelectId}
                      name={`roleAssignments[${index}].roleId`}
                      disabled={isReadOnly}
                      className={SELECT_FIELD_CLASSNAME}
                      value={row.roleId}
                      onChange={(event) => handleRowChange(row.key, { roleId: event.target.value })}
                    >
                      {roles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name} ({sp.maxDiscountPrefix} {role.maxDiscountPercent}%)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={branchSelectId}>{sp.roleAssignmentBranchLabel}</Label>
                    <select
                      id={branchSelectId}
                      name={`roleAssignments[${index}].branchId`}
                      disabled={isReadOnly}
                      className={SELECT_FIELD_CLASSNAME}
                      value={row.branchId}
                      onChange={(event) =>
                        handleRowChange(row.key, { branchId: event.target.value })
                      }
                    >
                      <option value="">{sp.allTenantBranchesOption}</option>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.code} — {branch.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {!isReadOnly && assignments.length > 1 ? (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleRemoveRow(row.key)}
                      className="gap-1.5 text-red-700 hover:text-red-800 dark:text-red-400"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>{sp.removeAssignment}</span>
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
            <span>{sp.addAssignment}</span>
          </Button>
        ) : null}
      </fieldset>

      {callerIsOwner && !isSelf ? (
        <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-700">
          <div className="flex items-start gap-2.5">
            <input
              id="staff-access-is-owner"
              name="isOwner"
              type="checkbox"
              className="erp-checkbox mt-2.5"
              disabled={isReadOnly}
              checked={isOwner}
              aria-describedby="staff-access-owner-hint"
              onChange={(event) => setIsOwner(event.target.checked)}
            />
            <div>
              <label
                htmlFor="staff-access-is-owner"
                className="inline-flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                {sp.ownerPrivilegeCheckbox}
              </label>
              <p
                id="staff-access-owner-hint"
                className="text-xs text-slate-500 dark:text-slate-400"
              >
                {sp.ownerPrivilegeHint}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <section
        data-testid="staff-effective-access-preview"
        className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-900/60"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold tracking-wider text-slate-700 uppercase dark:text-slate-200">
            {sp.effectiveAccessTitle}
          </h4>
          <span className="text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {effectiveAccess.permissionCodes.length} {sp.permissionCountSuffix} ·{" "}
            {sp.maxDiscountPrefix} {effectiveAccess.maxDiscountPercent}%
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300">
          {effectiveAccess.isTenantWide
            ? sp.effectiveScopeAllBranches
            : `${sp.effectiveScopeRestrictedPrefix} ${effectiveAccess.branchIds
                .map((id) => branchLabelById.get(id) ?? id)
                .join(", ")}`}
        </p>

        <div className="flex flex-wrap gap-1">
          {effectiveAccess.permissionCodes.map((code) => (
            <span
              key={code}
              className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200 dark:bg-slate-950 dark:text-slate-200 dark:ring-slate-700"
            >
              {code}
            </span>
          ))}
        </div>

        {canWriteRoles && customizablePrimaryRole && onCustomizeRole ? (
          <div className="pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onCustomizeRole(customizablePrimaryRole)}
            >
              {sp.customizeRolePrefix} &ldquo;{customizablePrimaryRole.name}&rdquo;
            </Button>
          </div>
        ) : null}
      </section>

      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        <Button type="button" variant="outline" onClick={onClose}>
          {isReadOnly ? t.common.close : t.common.cancel}
        </Button>
        {!isReadOnly ? (
          <Button
            type="submit"
            data-testid="staff-access-submit"
            disabled={updateMutation.isPending}
          >
            {updateMutation.isPending ? sp.savingAccess : sp.saveAccessButton}
          </Button>
        ) : null}
      </div>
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
  onSaved,
}: StaffAccessDrawerProps) {
  const { t } = useI18n();
  const sp = t.staffPermissions;

  const isTargetOwnerBlocked = Boolean(member?.isOwner && !callerIsOwner);
  const isReadOnly = !canWriteUsers || isSelf || isTargetOwnerBlocked;
  const title = member
    ? `${isReadOnly ? sp.staffAccessViewTitle : sp.staffAccessEditTitle} — ${member.fullName}`
    : sp.staffAccessEditTitle;

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={title}
      description={sp.staffAccessDesc}
      size="md"
      testId="staff-access-drawer"
    >
      {open && member ? (
        <StaffAccessForm
          key={`${member.membershipId}:${member.updatedAt}`}
          member={member}
          roles={roles}
          branches={branches}
          callerIsOwner={callerIsOwner}
          isSelf={isSelf}
          canWriteUsers={canWriteUsers}
          canWriteRoles={canWriteRoles}
          onClose={onClose}
          onCustomizeRole={onCustomizeRole}
          onSaved={onSaved}
        />
      ) : null}
    </SlideOverDrawer>
  );
}
