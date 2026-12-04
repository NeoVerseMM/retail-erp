"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { PageHeader, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { invalidateAllBranchQueries } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

function NewBranchFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={4} columns={2} label={t("actions.loading")} />;
}

export default function NewBranchPage() {
  return (
    <Suspense fallback={<NewBranchFallback />}>
      <NewBranchPageContent />
    </Suspense>
  );
}

function NewBranchPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t } = useI18n();
  const { pushToast } = useToast();

  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/branches");
  const canWrite = hasPermission("branches.write");

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [nameSecondary, setNameSecondary] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [createIsDefault, setCreateIsDefault] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/branches", {
        body: {
          code: code.trim(),
          name: name.trim(),
          nameSecondary: nameSecondary.trim() || null,
          phone: phone.trim().length > 0 ? phone.trim() : null,
          address: address.trim().length > 0 ? address.trim() : null,
          isDefault: createIsDefault,
          isActive: true,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("branches.createError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setFormError(null);
      pushToast({
        title: t("branches.createdToast", {
          code: created.code,
          name: created.name,
        }),
        variant: "success",
      });
      void invalidateAllBranchQueries(queryClient);
      router.push(returnTo);
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : t("branches.createError"));
    },
  });

  const breadcrumbs = [
    { label: t("pages.branches.title"), href: returnTo },
    { label: t("actions.newBranch") },
  ];

  if (!canWrite) {
    return (
      <div className="space-y-3" data-testid="branches-create-page">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("branches.addDrawerTitle")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.branches.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="branches.write" />
      </div>
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    if (!code.trim() || !name.trim()) {
      setFormError(t("branches.codeNameRequired"));
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="space-y-3" data-testid="branches-create-page">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={t("branches.addDrawerTitle")}
        subtitle={t("branches.addDrawerDesc")}
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.branches.title") })}
        breadcrumbs={breadcrumbs}
      />

      <Card variant="form" className="max-w-2xl">
        <CardHeader>
          <CardTitle>{t("branches.addDrawerTitle")}</CardTitle>
          <CardDescription>{t("branches.addDrawerDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form id="branches-create-form" onSubmit={handleSubmit} className="space-y-3.5">
            {formError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("branches.errorTitle")}</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="branch-code">{t("table.code")}</Label>
                <Input
                  id="branch-code"
                  placeholder="NORTH"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="branch-phone">{t("table.phone")}</Label>
                <Input
                  id="branch-phone"
                  placeholder={t("branches.phonePlaceholder")}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="branch-name">{t("branches.branchNameLabel")}</Label>
              <Input
                id="branch-name"
                placeholder={t("branches.branchNamePlaceholder")}
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="branch-name-secondary">{t("common.secondaryNameLabel")}</Label>
              <Input
                id="branch-name-secondary"
                placeholder={t("common.secondaryNamePlaceholder")}
                value={nameSecondary}
                onChange={(event) => setNameSecondary(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="branch-address">{t("branches.colAddress")}</Label>
              <Input
                id="branch-address"
                placeholder={t("branches.addressPlaceholder")}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
            </div>

            <label className="erp-type-body flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
              <Checkbox
                id="branch-is-default"
                checked={createIsDefault}
                onChange={(event) => setCreateIsDefault(event.target.checked)}
              />
              <span>{t("branches.setAsDefaultLabel")}</span>
            </label>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Button asChild type="button" variant="outline" size="sm">
                <Link href={returnTo}>{t("common.cancel")}</Link>
              </Button>
              <Button
                type="submit"
                size="sm"
                data-testid="branches-create-submit"
                disabled={createMutation.isPending}
              >
                {createMutation.isPending ? t("actions.creating") : t("branches.createButton")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
