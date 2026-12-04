"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useId, useState } from "react";
import { PageHeader, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RoleEditorForm } from "@/features/users/role-editor-form";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { ROLE_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

function NewRoleFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={3} label={t("actions.loading")} />;
}

export default function NewRolePage() {
  return (
    <Suspense fallback={<NewRoleFallback />}>
      <NewRoleContent />
    </Suspense>
  );
}

function NewRoleContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const { t } = useI18n();
  const { pushToast } = useToast();
  const formId = useId();

  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/users?tab=roles");
  const canWriteRoles = hasPermission("roles.write");
  const [isSaving, setIsSaving] = useState(false);

  const permissionsQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.permissions,
    enabled: canWriteRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/permissions");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadPermissions")));
      }
      return data;
    },
  });

  const breadcrumbs = [
    { label: t("pages.users.title"), href: returnTo },
    { label: t("detailNav.newRole") },
  ];

  if (!canWriteRoles) {
    return (
      <div className="space-y-3" data-testid="role-editor-page">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("detailNav.newRole")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="roles.write" />
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="role-editor-page">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={t("actions.createCustomRole")}
        subtitle={t("staffPermissions.roleDrawerCreateDesc")}
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
        breadcrumbs={breadcrumbs}
      />

      {permissionsQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.rolesUnavailable")}</AlertTitle>
          <AlertDescription>{permissionsQuery.error.message}</AlertDescription>
        </Alert>
      ) : (
        <Card variant="form" className="max-w-4xl">
          <CardHeader>
            <CardTitle>{t("actions.createCustomRole")}</CardTitle>
            <CardDescription>{t("staffPermissions.roleDrawerCreateDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <RoleEditorForm
              formId={formId}
              mode="create"
              role={null}
              permissions={permissionsQuery.data ?? []}
              permissionsLoading={permissionsQuery.isLoading}
              onPendingChange={setIsSaving}
              onSaved={(saved) => {
                pushToast({
                  title: t("users.roleCreatedToast", {
                    name: saved.name,
                    count: saved.permissionCodes.length,
                  }),
                  variant: "success",
                });
                router.push(returnTo);
              }}
            />

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Button asChild type="button" variant="outline" size="sm">
                <Link href={returnTo}>{t("common.cancel")}</Link>
              </Button>
              <Button
                type="submit"
                size="sm"
                form={formId}
                data-testid="role-editor-submit"
                disabled={isSaving || permissionsQuery.isLoading}
              >
                {isSaving ? t("staffPermissions.savingRole") : t("actions.createCustomRole")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
