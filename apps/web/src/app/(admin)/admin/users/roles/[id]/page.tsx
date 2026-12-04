"use client";

import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useId, useMemo, useState } from "react";
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isProtectedOwnerRole } from "@/features/users/permission-helpers";
import { RoleDeleteDialog } from "@/features/users/role-delete-dialog";
import { RoleEditorForm } from "@/features/users/role-editor-form";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { ROLE_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

function RoleDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function RoleDetailPage() {
  return (
    <Suspense fallback={<RoleDetailFallback />}>
      <RoleDetailContent />
    </Suspense>
  );
}

function RoleDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const { t } = useI18n();
  const { pushToast } = useToast();
  const formId = useId();

  const rawId = params?.id;
  const roleId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/users?tab=roles");

  const canReadRoles = hasPermission("roles.read");
  const canWriteRoles = hasPermission("roles.write");

  const [isSaving, setIsSaving] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const rolesQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.list,
    enabled: canReadRoles && Boolean(roleId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/roles");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadRoles")));
      }
      return data;
    },
  });

  const permissionsQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.permissions,
    enabled: canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/permissions");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadPermissions")));
      }
      return data;
    },
  });

  const role = useMemo(
    () => (rolesQuery.data ?? []).find((item) => item.id === roleId) ?? null,
    [roleId, rolesQuery.data],
  );
  const isOwnerRole = Boolean(role && isProtectedOwnerRole(role));
  const isReadOnly = !canWriteRoles || isOwnerRole;
  const canDeleteRole = Boolean(role && !role.isSystem && !isOwnerRole && canWriteRoles);

  const breadcrumbs = [
    { label: t("pages.users.title"), href: returnTo },
    { label: role ? role.name : t("detailNav.roleDetails") },
  ];

  if (!canReadRoles) {
    return (
      <div className="space-y-3" data-testid="role-editor-page">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("detailNav.roleDetails")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="roles.read" />
      </div>
    );
  }

  const pageTitle = role
    ? `${isReadOnly ? t("staffPermissions.roleDrawerViewTitle") : t("staffPermissions.roleDrawerEditTitle")} — ${role.name}`
    : t("detailNav.roleDetails");

  return (
    <div className="space-y-3" data-testid="role-editor-page">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={pageTitle}
        subtitle={
          isReadOnly
            ? t("staffPermissions.roleDrawerViewDesc")
            : t("staffPermissions.roleDrawerEditDesc")
        }
        badge={
          role ? (
            <StatusBadge
              status={role.isSystem ? "INFO" : "ACTIVE"}
              size="md"
              label={
                role.isSystem
                  ? t("staffPermissions.systemRoleBadge")
                  : t("staffPermissions.customRoleBadge")
              }
            />
          ) : undefined
        }
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
        breadcrumbs={breadcrumbs}
        actions={
          canDeleteRole && role ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              data-testid="role-detail-delete-button"
              aria-label={`${t("actions.delete")} ${role.name}`}
              onClick={() => setDeleteDialogOpen(true)}
              className="gap-1.5"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>{t("actions.delete")}</span>
            </Button>
          ) : undefined
        }
      />

      {rolesQuery.isLoading ? (
        <TableSkeleton rows={6} columns={3} label={t("detailNav.loadingRecord")} />
      ) : rolesQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.rolesUnavailable")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{rolesQuery.error.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !role ? (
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
        <Card variant="form" className="max-w-4xl">
          <CardHeader>
            <CardTitle>{role.name}</CardTitle>
            <CardDescription>
              {isReadOnly
                ? t("staffPermissions.roleDrawerViewDesc")
                : t("staffPermissions.roleDrawerEditDesc")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <RoleEditorForm
              key={`${role.id}:${role.updatedAt}`}
              formId={formId}
              mode={isReadOnly ? "view" : "edit"}
              role={role}
              permissions={permissionsQuery.data ?? []}
              permissionsLoading={permissionsQuery.isLoading}
              onPendingChange={setIsSaving}
              onSaved={(saved) => {
                pushToast({
                  title: t("users.roleUpdatedToast", { name: saved.name }),
                  variant: "success",
                });
                void rolesQuery.refetch();
                router.push(returnTo);
              }}
            />

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Button asChild type="button" variant="outline" size="sm">
                <Link href={returnTo}>{isReadOnly ? t("common.close") : t("common.cancel")}</Link>
              </Button>
              {!isReadOnly ? (
                <Button
                  type="submit"
                  size="sm"
                  form={formId}
                  data-testid="role-editor-submit"
                  disabled={isSaving || permissionsQuery.isLoading}
                >
                  {isSaving
                    ? t("staffPermissions.savingRole")
                    : t("staffPermissions.saveRoleButton")}
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      )}

      <RoleDeleteDialog
        open={deleteDialogOpen && Boolean(role)}
        role={role}
        onClose={() => setDeleteDialogOpen(false)}
        onDeleted={(deleted) => {
          setDeleteDialogOpen(false);
          pushToast({
            title: t("users.roleDeletedToast", { name: deleted.name }),
            variant: "info",
          });
          router.push(returnTo);
        }}
      />
    </div>
  );
}
