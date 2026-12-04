"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type FormEvent } from "react";
import { PageHeader, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { BRANCH_QUERY_KEYS, ROLE_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

function NewStaffFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={2} label={t("actions.loading")} />;
}

export default function NewStaffMemberPage() {
  return (
    <Suspense fallback={<NewStaffFallback />}>
      <NewStaffMemberContent />
    </Suspense>
  );
}

function NewStaffMemberContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/users");
  const canWriteUsers = hasPermission("users.write");
  const canReadRoles = hasPermission("roles.read");
  const canReadBranches = hasPermission("branches.read");

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.list,
    enabled: canWriteUsers && canReadRoles,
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
    enabled: canWriteUsers && canReadBranches,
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

  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const effectiveRoleId = roleId || roles[0]?.id || "";

  const createUserMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/users", {
        body: {
          email: email.trim().toLowerCase(),
          fullName: fullName.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          password,
          isOwner: false,
          roleAssignments: [
            {
              roleId: effectiveRoleId,
              branchId: branchId || null,
            },
          ],
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("users.createStaffError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setFeedbackError(null);
      pushToast({
        title: t("users.addedStaffToast", {
          email: created.email,
          status: localizeStatus(created.status),
        }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      router.push(returnTo);
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("users.createStaffError"));
    },
  });

  const breadcrumbs = [
    { label: t("pages.users.title"), href: returnTo },
    { label: t("detailNav.newStaff") },
  ];

  if (!canWriteUsers) {
    return (
      <div className="space-y-3" data-testid="users-add-page">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("detailNav.newStaff")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="users.write" />
      </div>
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    if (!email.trim() || !fullName.trim() || !password) {
      setFeedbackError(t("users.createStaffRequired"));
      return;
    }
    if (!effectiveRoleId) {
      setFeedbackError(t("users.createStaffRoleRequired"));
      return;
    }
    createUserMutation.mutate();
  }

  return (
    <div className="space-y-3" data-testid="users-add-page">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={t("actions.addStaff")}
        subtitle={t("users.addDrawerDesc")}
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.users.title") })}
        breadcrumbs={breadcrumbs}
      />

      <Card variant="form" className="max-w-2xl">
        <CardHeader>
          <CardTitle>{t("actions.addStaff")}</CardTitle>
          <CardDescription>{t("users.addDrawerDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form id="users-add-form" onSubmit={handleSubmit} className="space-y-4">
            {feedbackError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="staff-email">{t("common.workEmail")}</Label>
                <Input
                  id="staff-email"
                  type="email"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={t("users.workEmailPlaceholder")}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staff-name">{t("users.fullNameLabel")}</Label>
                <Input
                  id="staff-name"
                  placeholder={t("users.fullNamePlaceholder")}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staff-phone">{t("common.phoneOptional")}</Label>
                <Input
                  id="staff-phone"
                  placeholder={t("users.phonePlaceholder")}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staff-password">{t("users.initialPasswordLabel")}</Label>
                <Input
                  id="staff-password"
                  type="password"
                  placeholder={t("users.initialPasswordPlaceholder")}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="staff-role">{t("table.role")}</Label>
                <Select
                  id="staff-role"
                  value={effectiveRoleId}
                  onChange={(event) => setRoleId(event.target.value)}
                >
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name} ({t("staffPermissions.maxDiscountPrefix")}{" "}
                      {role.maxDiscountPercent}% {t("users.discAbbr")})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="staff-branch">{t("users.branchRestrictionLabel")}</Label>
                <Select
                  id="staff-branch"
                  value={branchId}
                  onChange={(event) => setBranchId(event.target.value)}
                >
                  <option value="">{t("staffPermissions.allTenantBranchesOption")}</option>
                  {(branchesQuery.data ?? []).map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.code} — {branch.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Button asChild type="button" variant="outline" size="sm">
                <Link href={returnTo}>{t("common.cancel")}</Link>
              </Button>
              <Button
                type="submit"
                size="sm"
                data-testid="users-add-submit"
                disabled={createUserMutation.isPending}
              >
                {createUserMutation.isPending ? t("actions.saving") : t("actions.addStaff")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
