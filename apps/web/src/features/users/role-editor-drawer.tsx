"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, Search, ShieldCheck } from "lucide-react";
import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { invalidateAllRoleQueries } from "@/lib/query-keys";
import {
  groupPermissionsByDomain,
  isProtectedOwnerRole,
  validateRoleEditorForm,
  type PermissionItemDto,
  type RoleEditorFieldErrors,
  type RoleItemDto,
} from "./permission-helpers";

interface RoleEditorDrawerProps {
  readonly open: boolean;
  readonly mode: "create" | "edit" | "view";
  readonly role: RoleItemDto | null;
  readonly permissions: readonly PermissionItemDto[];
  readonly permissionsLoading: boolean;
  readonly onClose: () => void;
  readonly onSaved: (role: RoleItemDto, action: "created" | "updated") => void;
}

interface RoleEditorFormProps {
  readonly mode: "create" | "edit" | "view";
  readonly role: RoleItemDto | null;
  readonly permissions: readonly PermissionItemDto[];
  readonly permissionsLoading: boolean;
  readonly onClose: () => void;
  readonly onSaved: (role: RoleItemDto, action: "created" | "updated") => void;
}

function RoleEditorForm({
  mode,
  role,
  permissions,
  permissionsLoading,
  onClose,
  onSaved,
}: RoleEditorFormProps) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const sp = t.staffPermissions;
  const formTitleId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLInputElement>(null);

  const isOwnerRole = Boolean(role && isProtectedOwnerRole(role));
  const isSystemRole = Boolean(role?.isSystem);
  const isReadOnly = mode === "view" || isOwnerRole;

  const [name, setName] = useState(() => (mode === "create" || !role ? "" : role.name));
  const [description, setDescription] = useState(() =>
    mode === "create" || !role ? "" : (role.description ?? ""),
  );
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(() =>
    mode === "create" || !role ? "0.00" : role.maxDiscountPercent,
  );
  const [selectedCodes, setSelectedCodes] = useState<string[]>(() =>
    mode === "create" || !role ? [] : [...role.permissionCodes],
  );
  const [permSearch, setPermSearch] = useState("");
  const [fieldErrors, setFieldErrors] = useState<RoleEditorFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);
  const groupedDomains = useMemo(
    () => groupPermissionsByDomain(permissions, permSearch),
    [permissions, permSearch],
  );

  const saveMutation = useMutation({
    mutationFn: async (): Promise<{ readonly saved: RoleItemDto; readonly action: "created" | "updated" }> => {
      const normalizedCodes = [...new Set(selectedCodes)].sort();
      if (mode === "create" || !role) {
        const { data, error } = await apiClient.POST("/api/v1/roles", {
          body: {
            name: name.trim(),
            description: description.trim() ? description.trim() : null,
            maxDiscountPercent: maxDiscountPercent.trim(),
            permissionCodes: normalizedCodes,
          },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, "Unable to create role."));
        }
        return { saved: data, action: "created" };
      }

      const { data, error } = await apiClient.PATCH("/api/v1/roles/{id}", {
        params: { path: { id: role.id } },
        body: {
          ...(!role.isSystem ? { name: name.trim() } : {}),
          description: description.trim() ? description.trim() : null,
          maxDiscountPercent: maxDiscountPercent.trim(),
          permissionCodes: normalizedCodes,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update role."));
      }
      return { saved: data, action: "updated" };
    },
    onSuccess: async ({ saved, action }) => {
      setSubmitError(null);
      await invalidateAllRoleQueries(queryClient);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onSaved(saved, action);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : "Failed to save role.");
    },
  });

  function togglePermission(code: string): void {
    if (isReadOnly) {
      return;
    }
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  }

  function toggleDomainGroup(codes: readonly string[], shouldSelectAll: boolean): void {
    if (isReadOnly) {
      return;
    }
    const groupSet = new Set(codes);
    setSelectedCodes((prev) => {
      if (shouldSelectAll) {
        return [...new Set([...prev, ...codes])];
      }
      return prev.filter((code) => !groupSet.has(code));
    });
  }

  function handleBlurField(field: keyof RoleEditorFieldErrors): void {
    if (isReadOnly) {
      return;
    }
    const nextErrors = validateRoleEditorForm({
      name,
      description,
      maxDiscountPercent,
      isSystem: isSystemRole,
    });
    setFieldErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (isReadOnly) {
      return;
    }
    setSubmitError(null);
    const errors = validateRoleEditorForm({
      name,
      description,
      maxDiscountPercent,
      isSystem: isSystemRole,
    });
    setFieldErrors(errors);

    if (errors.name) {
      nameRef.current?.focus();
      return;
    }
    if (errors.maxDiscountPercent) {
      discountRef.current?.focus();
      return;
    }
    if (errors.description) {
      descriptionRef.current?.focus();
      return;
    }

    saveMutation.mutate();
  }

  const formAccessibleTitle =
    mode === "create"
      ? sp.roleDrawerCreateTitle
      : isReadOnly
        ? `${sp.roleDrawerViewTitle}${role ? ` — ${role.name}` : ""}`
        : `${sp.roleDrawerEditTitle}${role ? ` — ${role.name}` : ""}`;

  return (
    <form aria-labelledby={formTitleId} onSubmit={handleSubmit} noValidate className="space-y-5">
      <h3 id={formTitleId} className="sr-only">
        {formAccessibleTitle}
      </h3>

      {isOwnerRole ? (
        <Alert data-testid="role-editor-owner-notice">
          <Lock className="size-4" aria-hidden="true" />
          <AlertTitle>{sp.protectedLabel}</AlertTitle>
          <AlertDescription>{sp.ownerRoleProtectedAlert}</AlertDescription>
        </Alert>
      ) : null}

      {isSystemRole && !isOwnerRole && mode === "edit" ? (
        <Alert>
          <ShieldCheck className="size-4" aria-hidden="true" />
          <AlertTitle>{sp.systemRoleBadge}</AlertTitle>
          <AlertDescription>{sp.systemRoleNameLockedHint}</AlertDescription>
        </Alert>
      ) : null}

      {submitError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Unable to save role</AlertTitle>
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="role-editor-name">
            {sp.roleNameLabel}{" "}
            {!isSystemRole && !isReadOnly ? <span aria-hidden="true">*</span> : null}
          </Label>
          <Input
            ref={nameRef}
            id="role-editor-name"
            name="name"
            required={!isSystemRole}
            minLength={2}
            maxLength={80}
            disabled={isReadOnly || isSystemRole}
            placeholder={sp.roleNamePlaceholder}
            value={name}
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? "role-editor-name-error" : undefined}
            onBlur={() => handleBlurField("name")}
            onChange={(event) => {
              setName(event.target.value);
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
            }}
          />
          {fieldErrors.name ? (
            <p id="role-editor-name-error" className="text-xs text-red-700 dark:text-red-400">
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="role-editor-max-discount">
            {sp.maxDiscountLabel} {!isReadOnly ? <span aria-hidden="true">*</span> : null}
          </Label>
          <Input
            ref={discountRef}
            id="role-editor-max-discount"
            name="maxDiscountPercent"
            type="text"
            inputMode="decimal"
            required
            disabled={isReadOnly}
            value={maxDiscountPercent}
            className="tabular-nums"
            aria-invalid={fieldErrors.maxDiscountPercent ? true : undefined}
            aria-describedby={
              fieldErrors.maxDiscountPercent
                ? "role-editor-discount-error"
                : "role-editor-discount-hint"
            }
            onBlur={() => handleBlurField("maxDiscountPercent")}
            onChange={(event) => {
              setMaxDiscountPercent(event.target.value);
              if (fieldErrors.maxDiscountPercent) {
                setFieldErrors((prev) => ({ ...prev, maxDiscountPercent: undefined }));
              }
            }}
          />
          {fieldErrors.maxDiscountPercent ? (
            <p id="role-editor-discount-error" className="text-xs text-red-700 dark:text-red-400">
              {fieldErrors.maxDiscountPercent}
            </p>
          ) : (
            <p
              id="role-editor-discount-hint"
              className="text-xs text-slate-500 dark:text-slate-400"
            >
              {sp.maxDiscountHint}
            </p>
          )}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="role-editor-description">{sp.roleDescriptionLabel}</Label>
          <Input
            ref={descriptionRef}
            id="role-editor-description"
            name="description"
            maxLength={255}
            disabled={isReadOnly}
            placeholder={sp.roleDescriptionPlaceholder}
            value={description}
            aria-invalid={fieldErrors.description ? true : undefined}
            aria-describedby={fieldErrors.description ? "role-editor-description-error" : undefined}
            onBlur={() => handleBlurField("description")}
            onChange={(event) => {
              setDescription(event.target.value);
              if (fieldErrors.description) {
                setFieldErrors((prev) => ({ ...prev, description: undefined }));
              }
            }}
          />
          {fieldErrors.description ? (
            <p
              id="role-editor-description-error"
              className="text-xs text-red-700 dark:text-red-400"
            >
              {fieldErrors.description}
            </p>
          ) : null}
        </div>
      </div>

      <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {selectedSet.size} / {permissions.length} {sp.permissionsSelectedSummary}
          </p>
          {!isReadOnly ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSelectedCodes(permissions.map((p) => p.code))}
              >
                {sp.selectAllPermissions}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSelectedCodes([])}>
                {sp.clearAllPermissions}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="role-editor-perm-search" className="sr-only">
            {sp.permissionSearchLabel}
          </Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              id="role-editor-perm-search"
              name="permissionSearch"
              type="search"
              placeholder={sp.permissionSearchPlaceholder}
              value={permSearch}
              onChange={(event) => setPermSearch(event.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {permissionsLoading ? (
          <p className="py-4 text-sm text-slate-500 dark:text-slate-400">{t.actions.loading}</p>
        ) : groupedDomains.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
            {sp.noMatchingPermissions}
          </p>
        ) : (
          <div className="space-y-3">
            {groupedDomains.map((group) => {
              const groupCodes = group.permissions.map((p) => p.code);
              const selectedInGroup = groupCodes.filter((code) => selectedSet.has(code)).length;
              const allSelected = selectedInGroup === groupCodes.length && groupCodes.length > 0;
              const someSelected = selectedInGroup > 0 && selectedInGroup < groupCodes.length;
              const groupLabel = sp.domainGroups[group.key];
              const groupToggleId = `perm-group-${group.key}`;

              return (
                <fieldset
                  key={group.key}
                  data-testid={`perm-group-${group.key}`}
                  className="rounded-lg border border-slate-200 bg-slate-50/40 p-3 dark:border-slate-700 dark:bg-slate-900/50"
                >
                  <legend className="px-1 text-xs font-semibold tracking-wider text-slate-700 uppercase dark:text-slate-200">
                    {groupLabel}
                  </legend>

                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-200/80 pb-2 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <input
                        id={groupToggleId}
                        type="checkbox"
                        className="erp-checkbox"
                        disabled={isReadOnly}
                        checked={allSelected}
                        ref={(el) => {
                          if (el) {
                            el.indeterminate = someSelected;
                          }
                        }}
                        onChange={() => toggleDomainGroup(groupCodes, !allSelected)}
                      />
                      <label
                        htmlFor={groupToggleId}
                        className="inline-flex min-h-[44px] cursor-pointer items-center text-xs font-medium text-slate-700 dark:text-slate-200"
                      >
                        {sp.groupSelectAllPrefix} {groupLabel}
                      </label>
                    </div>
                    <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                      {selectedInGroup} / {groupCodes.length}
                    </span>
                  </div>

                  <div className="grid gap-1 sm:grid-cols-2">
                    {group.permissions.map((perm) => {
                      const inputId = `perm-${perm.code}`;
                      const checked = selectedSet.has(perm.code);
                      return (
                        <div
                          key={perm.code}
                          className="flex items-start gap-2.5 rounded-md px-2 py-1 hover:bg-white dark:hover:bg-slate-800/70"
                        >
                          <input
                            id={inputId}
                            name="permissionCodes"
                            type="checkbox"
                            className="erp-checkbox mt-3"
                            disabled={isReadOnly}
                            checked={checked}
                            onChange={() => togglePermission(perm.code)}
                          />
                          <label
                            htmlFor={inputId}
                            className="flex min-h-[44px] flex-1 cursor-pointer flex-col justify-center py-1 text-xs"
                          >
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {perm.description}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {perm.code}
                            </span>
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        <Button type="button" variant="outline" onClick={onClose}>
          {isReadOnly ? t.common.close : t.common.cancel}
        </Button>
        {!isReadOnly ? (
          <Button
            type="submit"
            data-testid="role-editor-submit"
            disabled={saveMutation.isPending || permissionsLoading}
          >
            {saveMutation.isPending
              ? sp.savingRole
              : mode === "create"
                ? sp.createRoleSubmitButton
                : sp.saveRoleButton}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function RoleEditorDrawer({
  open,
  mode,
  role,
  permissions,
  permissionsLoading,
  onClose,
  onSaved,
}: RoleEditorDrawerProps) {
  const { t } = useI18n();
  const sp = t.staffPermissions;

  const isOwnerRole = Boolean(role && isProtectedOwnerRole(role));
  const isReadOnly = mode === "view" || isOwnerRole;

  const drawerTitle =
    mode === "create"
      ? sp.roleDrawerCreateTitle
      : isReadOnly
        ? `${sp.roleDrawerViewTitle}${role ? ` — ${role.name}` : ""}`
        : `${sp.roleDrawerEditTitle}${role ? ` — ${role.name}` : ""}`;

  const drawerDescription =
    mode === "create"
      ? sp.roleDrawerCreateDesc
      : isReadOnly
        ? sp.roleDrawerViewDesc
        : sp.roleDrawerEditDesc;

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={drawerTitle}
      description={drawerDescription}
      size="lg"
      testId="role-editor-drawer"
    >
      {open ? (
        <RoleEditorForm
          key={`${mode}:${role?.id ?? "new"}:${role?.updatedAt ?? ""}`}
          mode={mode}
          role={role}
          permissions={permissions}
          permissionsLoading={permissionsLoading}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </SlideOverDrawer>
  );
}
