"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchInput } from "@/components/ui/search-input";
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
  readonly onRequestDelete?: (role: RoleItemDto) => void;
  readonly onSaved: (role: RoleItemDto, action: "created" | "updated") => void;
}

interface RoleEditorFormProps {
  readonly formId: string;
  readonly mode: "create" | "edit" | "view";
  readonly role: RoleItemDto | null;
  readonly permissions: readonly PermissionItemDto[];
  readonly permissionsLoading: boolean;
  readonly onPendingChange: (pending: boolean) => void;
  readonly onSaved: (role: RoleItemDto, action: "created" | "updated") => void;
}

function RoleEditorForm({
  formId,
  mode,
  role,
  permissions,
  permissionsLoading,
  onPendingChange,
  onSaved,
}: RoleEditorFormProps) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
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
    mutationFn: async (): Promise<{
      readonly saved: RoleItemDto;
      readonly action: "created" | "updated";
    }> => {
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
          throw new Error(extractApiErrorMessage(error, t("users.unableCreateRoleError")));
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
        throw new Error(extractApiErrorMessage(error, t("users.unableUpdateRoleError")));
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
      setSubmitError(err instanceof Error ? err.message : t("users.saveRoleFailedError"));
    },
  });

  useEffect(() => {
    onPendingChange(saveMutation.isPending);
    return () => onPendingChange(false);
  }, [onPendingChange, saveMutation.isPending]);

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

  const validationMessages = useMemo(
    () => ({
      nameTooShort: t("users.roleNameTooShort"),
      nameTooLong: t("users.roleNameTooLong"),
      descriptionTooLong: t("users.roleDescTooLong"),
      invalidDiscountFormat: t("users.invalidDiscountFormat"),
      discountOutOfRange: t("users.discountOutOfRange"),
    }),
    [t],
  );

  function handleBlurField(field: keyof RoleEditorFieldErrors): void {
    if (isReadOnly) {
      return;
    }
    const nextErrors = validateRoleEditorForm(
      {
        name,
        description,
        maxDiscountPercent,
        isSystem: isSystemRole,
      },
      validationMessages,
    );
    setFieldErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (isReadOnly) {
      return;
    }
    setSubmitError(null);
    const errors = validateRoleEditorForm(
      {
        name,
        description,
        maxDiscountPercent,
        isSystem: isSystemRole,
      },
      validationMessages,
    );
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
      ? t("actions.createCustomRole")
      : isReadOnly
        ? `${t("staffPermissions.roleDrawerViewTitle")}${role ? ` — ${role.name}` : ""}`
        : `${t("staffPermissions.roleDrawerEditTitle")}${role ? ` — ${role.name}` : ""}`;

  return (
    <form
      id={formId}
      aria-labelledby={formTitleId}
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4"
    >
      <h3 id={formTitleId} className="sr-only">
        {formAccessibleTitle}
      </h3>

      {isOwnerRole ? (
        <Alert data-testid="role-editor-owner-notice">
          <Lock className="size-4" aria-hidden="true" />
          <AlertTitle>{t("staffPermissions.protectedLabel")}</AlertTitle>
          <AlertDescription>{t("staffPermissions.ownerRoleProtectedAlert")}</AlertDescription>
        </Alert>
      ) : null}

      {isSystemRole && !isOwnerRole && mode === "edit" ? (
        <Alert>
          <ShieldCheck className="size-4" aria-hidden="true" />
          <AlertTitle>{t("staffPermissions.systemRoleBadge")}</AlertTitle>
          <AlertDescription>{t("staffPermissions.systemRoleNameLockedHint")}</AlertDescription>
        </Alert>
      ) : null}

      {submitError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("users.unableSaveRoleTitle")}</AlertTitle>
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="role-editor-name">
            {t("staffPermissions.roleNameLabel")}{" "}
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
            placeholder={t("staffPermissions.roleNamePlaceholder")}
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
            <p id="role-editor-name-error" className="text-xs text-[var(--status-danger-fg)]">
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="role-editor-max-discount">
            {t("staffPermissions.maxDiscountLabel")}{" "}
            {!isReadOnly ? <span aria-hidden="true">*</span> : null}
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
            <p id="role-editor-discount-error" className="text-xs text-[var(--status-danger-fg)]">
              {fieldErrors.maxDiscountPercent}
            </p>
          ) : (
            <p id="role-editor-discount-hint" className="text-xs text-[var(--text-muted)]">
              {t("staffPermissions.maxDiscountHint")}
            </p>
          )}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="role-editor-description">{t("common.descriptionOptional")}</Label>
          <Input
            ref={descriptionRef}
            id="role-editor-description"
            name="description"
            maxLength={255}
            disabled={isReadOnly}
            placeholder={t("staffPermissions.roleDescriptionPlaceholder")}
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
              className="text-xs text-[var(--status-danger-fg)]"
            >
              {fieldErrors.description}
            </p>
          ) : null}
        </div>
      </div>

      <section className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
        <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {selectedSet.size} / {permissions.length}{" "}
              {t("staffPermissions.permissionsSelectedSummary")}
            </p>
            {!isReadOnly ? (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedCodes(permissions.map((p) => p.code))}
                >
                  {t("staffPermissions.selectAllPermissions")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedCodes([])}
                >
                  {t("staffPermissions.clearAllPermissions")}
                </Button>
              </div>
            ) : null}
          </div>

          <div>
            <Label htmlFor="role-editor-perm-search" className="sr-only">
              {t("staffPermissions.permissionSearchLabel")}
            </Label>
            <SearchInput
              id="role-editor-perm-search"
              name="permissionSearch"
              placeholder={t("staffPermissions.permissionSearchPlaceholder")}
              value={permSearch}
              onChange={(event) => setPermSearch(event.target.value)}
              onClear={() => setPermSearch("")}
              clearLabel={t("users.clearPermSearchLabel")}
            />
          </div>
        </div>

        {permissionsLoading ? (
          <p className="py-4 text-sm text-[var(--text-muted)]">{t("actions.loading")}</p>
        ) : groupedDomains.length === 0 ? (
          <p className="erp-surface-subtle rounded-[var(--radius-md)] p-4 text-center text-sm text-[var(--text-muted)]">
            {t("staffPermissions.noMatchingPermissions")}
          </p>
        ) : (
          <div className="space-y-3">
            {groupedDomains.map((group) => {
              const groupCodes = group.permissions.map((p) => p.code);
              const selectedInGroup = groupCodes.filter((code) => selectedSet.has(code)).length;
              const allSelected = selectedInGroup === groupCodes.length && groupCodes.length > 0;
              const someSelected = selectedInGroup > 0 && selectedInGroup < groupCodes.length;
              const groupLabel = t(`staffPermissions.domainGroups.${group.key}`);
              const groupToggleId = `perm-group-${group.key}`;

              return (
                <fieldset
                  key={group.key}
                  data-testid={`perm-group-${group.key}`}
                  className="erp-surface-subtle rounded-[var(--radius-md)] p-2.5"
                >
                  <legend className="px-1 text-xs font-semibold text-[var(--text-secondary)]">
                    {groupLabel}
                  </legend>

                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                    <div className="flex items-center gap-2.5">
                      <Checkbox
                        id={groupToggleId}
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
                        className="inline-flex min-h-[44px] cursor-pointer items-center text-xs font-medium text-[var(--text-secondary)]"
                      >
                        {t("staffPermissions.groupSelectAllPrefix")} {groupLabel}
                      </label>
                    </div>
                    <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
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
                          className="flex items-start gap-2.5 rounded-[var(--radius-control-web)] px-2 py-1 hover:bg-[var(--bg-surface-muted)]"
                        >
                          <Checkbox
                            id={inputId}
                            name="permissionCodes"
                            className="mt-3"
                            disabled={isReadOnly}
                            checked={checked}
                            onChange={() => togglePermission(perm.code)}
                          />
                          <label
                            htmlFor={inputId}
                            className="flex min-h-[44px] flex-1 cursor-pointer flex-col justify-center py-1 text-xs"
                          >
                            <span className="font-medium text-[var(--text-primary)]">
                              {perm.description}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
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
  onRequestDelete,
  onSaved,
}: RoleEditorDrawerProps) {
  const { t } = useI18n();
  const formId = useId();
  const [isSaving, setIsSaving] = useState(false);

  const isOwnerRole = Boolean(role && isProtectedOwnerRole(role));
  const isReadOnly = mode === "view" || isOwnerRole;
  const canDeleteRole = Boolean(
    mode === "edit" && role && !role.isSystem && !isOwnerRole && onRequestDelete,
  );

  const drawerTitle =
    mode === "create"
      ? t("actions.createCustomRole")
      : isReadOnly
        ? `${t("staffPermissions.roleDrawerViewTitle")}${role ? ` — ${role.name}` : ""}`
        : `${t("staffPermissions.roleDrawerEditTitle")}${role ? ` — ${role.name}` : ""}`;

  const drawerDescription =
    mode === "create"
      ? t("staffPermissions.roleDrawerCreateDesc")
      : isReadOnly
        ? t("staffPermissions.roleDrawerViewDesc")
        : t("staffPermissions.roleDrawerEditDesc");

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={drawerTitle}
      description={drawerDescription}
      size="lg"
      testId="role-editor-drawer"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {canDeleteRole && role && onRequestDelete ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                aria-label={`${t("actions.delete")} ${role.name}`}
                onClick={() => onRequestDelete(role)}
                className="gap-1"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>{t("actions.delete")}</span>
              </Button>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              {isReadOnly ? t("common.close") : t("common.cancel")}
            </Button>
            {!isReadOnly ? (
              <Button
                type="submit"
                size="sm"
                form={formId}
                data-testid="role-editor-submit"
                disabled={isSaving || permissionsLoading}
              >
                {isSaving
                  ? t("staffPermissions.savingRole")
                  : mode === "create"
                    ? t("actions.createCustomRole")
                    : t("staffPermissions.saveRoleButton")}
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      {open ? (
        <RoleEditorForm
          key={`${mode}:${role?.id ?? "new"}:${role?.updatedAt ?? ""}`}
          formId={formId}
          mode={mode}
          role={role}
          permissions={permissions}
          permissionsLoading={permissionsLoading}
          onPendingChange={setIsSaving}
          onSaved={onSaved}
        />
      ) : null}
    </SlideOverDrawer>
  );
}
