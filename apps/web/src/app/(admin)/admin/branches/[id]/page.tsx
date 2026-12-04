"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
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
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { BRANCH_QUERY_KEYS, invalidateAllBranchQueries } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type BranchItem = components["schemas"]["BranchItemDto"];

function BranchDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function BranchDetailPage() {
  return (
    <Suspense fallback={<BranchDetailFallback />}>
      <BranchDetailContent />
    </Suspense>
  );
}

function BranchEditForm({
  branch,
  returnTo,
  onUpdated,
  onError,
}: {
  readonly branch: BranchItem;
  readonly returnTo: string;
  readonly onUpdated: (updated: BranchItem) => void;
  readonly onError: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const { pushToast } = useToast();

  const [editName, setEditName] = useState(branch.name);
  const [editNameSecondary, setEditNameSecondary] = useState(branch.nameSecondary ?? "");
  const [editPhone, setEditPhone] = useState(branch.phone ?? "");
  const [editAddress, setEditAddress] = useState(branch.address ?? "");
  const [editIsDefault, setEditIsDefault] = useState(branch.isDefault);

  const editMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: branch.id } },
        body: {
          name: editName.trim(),
          nameSecondary: editNameSecondary.trim().length > 0 ? editNameSecondary.trim() : null,
          phone: editPhone.trim().length > 0 ? editPhone.trim() : null,
          address: editAddress.trim().length > 0 ? editAddress.trim() : null,
          ...(branch.isActive && !branch.isDefault && editIsDefault ? { isDefault: true } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("branches.updateError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      pushToast({
        title: t("branches.updatedToast", {
          code: updated.code,
          name: updated.name,
        }),
        variant: "success",
      });
      void invalidateAllBranchQueries(queryClient);
      onUpdated(updated);
    },
    onError: (err) => {
      onError(err instanceof Error ? err.message : t("branches.updateError"));
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!editName.trim()) {
      onError(t("branches.nameRequired"));
      return;
    }
    editMutation.mutate();
  }

  return (
    <form id="branches-edit-form" onSubmit={handleSubmit} className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-branch-code">{t("table.code")}</Label>
          <Input id="edit-branch-code" value={branch.code} disabled />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-branch-phone">{t("table.phone")}</Label>
          <Input
            id="edit-branch-phone"
            placeholder={t("branches.phonePlaceholder")}
            value={editPhone}
            onChange={(event) => setEditPhone(event.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-branch-name">{t("branches.branchNameLabel")}</Label>
        <Input
          id="edit-branch-name"
          placeholder={t("branches.editNamePlaceholder")}
          value={editName}
          onChange={(event) => setEditName(event.target.value)}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-branch-name-secondary">{t("common.secondaryNameLabel")}</Label>
        <Input
          id="edit-branch-name-secondary"
          placeholder={t("common.secondaryNamePlaceholder")}
          value={editNameSecondary}
          onChange={(event) => setEditNameSecondary(event.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-branch-address">{t("branches.colAddress")}</Label>
        <Input
          id="edit-branch-address"
          placeholder={t("branches.addressPlaceholder")}
          value={editAddress}
          onChange={(event) => setEditAddress(event.target.value)}
        />
      </div>

      {branch.isActive && !branch.isDefault ? (
        <label className="erp-type-body flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
          <Checkbox
            id="edit-branch-is-default"
            checked={editIsDefault}
            onChange={(event) => setEditIsDefault(event.target.checked)}
          />
          <span>{t("branches.setAsDefaultLabel")}</span>
        </label>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
        <Button asChild type="button" variant="outline" size="sm">
          <Link href={returnTo}>{t("common.cancel")}</Link>
        </Button>
        <Button
          type="submit"
          size="sm"
          data-testid="branches-edit-submit"
          disabled={editMutation.isPending}
        >
          {editMutation.isPending ? t("actions.saving") : t("actions.saveChanges")}
        </Button>
      </div>
    </form>
  );
}

function BranchDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, locale, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const rawId = params?.id;
  const branchId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/branches");

  const canRead = hasPermission("branches.read");
  const canWrite = hasPermission("branches.write");

  const [formError, setFormError] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const branchQuery = useQuery({
    queryKey: [...BRANCH_QUERY_KEYS.all, "detail", branchId],
    enabled: canRead && Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches/{id}", {
        params: { path: { id: branchId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data;
    },
  });

  const setDefaultMutation = useMutation({
    mutationFn: async (target: BranchItem) => {
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: target.id } },
        body: { isDefault: true },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("branches.assignDefaultError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFormError(null);
      pushToast({
        title: t("branches.assignedDefaultToast", {
          code: updated.code,
          name: updated.name,
        }),
        variant: "success",
      });
      void invalidateAllBranchQueries(queryClient);
      void branchQuery.refetch();
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : t("branches.assignDefaultError"));
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (target: BranchItem) => {
      const nextActive = !target.isActive;
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: target.id } },
        body: { isActive: nextActive },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(
            error,
            nextActive ? t("branches.activateError") : t("branches.deactivateError"),
          ),
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      setDeleteModalOpen(false);
      setDeleteError(null);
      setFormError(null);
      pushToast({
        title: t(updated.isActive ? "branches.activatedToast" : "branches.deactivatedToast", {
          code: updated.code,
          name: updated.name,
        }),
        variant: "success",
      });
      void invalidateAllBranchQueries(queryClient);
      void branchQuery.refetch();
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : t("branches.statusUpdateError");
      if (deleteModalOpen) {
        setDeleteError(message);
      } else {
        setFormError(message);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (target: BranchItem) => {
      const { error } = await apiClient.DELETE("/api/v1/branches/{id}", {
        params: { path: { id: target.id } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("branches.deleteError")));
      }
      return target;
    },
    onSuccess: (deleted) => {
      setDeleteModalOpen(false);
      setDeleteError(null);
      setFormError(null);
      pushToast({
        title: t("branches.deletedToast", {
          code: deleted.code,
          name: deleted.name,
        }),
        variant: "success",
      });
      void invalidateAllBranchQueries(queryClient);
      router.push(returnTo);
    },
    onError: (err) => {
      setDeleteError(err instanceof Error ? err.message : t("branches.deleteError"));
    },
  });

  const branch = branchQuery.data;
  const isActionPending =
    setDefaultMutation.isPending || toggleStatusMutation.isPending || deleteMutation.isPending;

  const breadcrumbs = [
    { label: t("pages.branches.title"), href: returnTo },
    { label: branch ? branch.code : t("detailNav.branchDetails") },
  ];

  if (!canRead) {
    return (
      <div className="space-y-3" data-testid="branches-detail-page">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("detailNav.branchDetails")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.branches.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="branches.read" />
      </div>
    );
  }

  function closeDeleteModal(): void {
    if (deleteMutation.isPending || toggleStatusMutation.isPending) {
      return;
    }
    setDeleteModalOpen(false);
    setDeleteError(null);
  }

  return (
    <div className="space-y-3" data-testid="branches-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={
          branch
            ? t("branches.editDrawerTitleWithCode", { code: branch.code })
            : t("detailNav.branchDetails")
        }
        subtitle={t("branches.editDrawerDesc")}
        badge={
          branch ? (
            <>
              <StatusBadge status={branch.isActive ? "ACTIVE" : "INACTIVE"} size="md" />
              {branch.isDefault ? (
                <StatusBadge status="ACTIVE" label={t("common.default")} />
              ) : null}
            </>
          ) : undefined
        }
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.branches.title") })}
        breadcrumbs={breadcrumbs}
      />

      {formError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("branches.errorTitle")}</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      {branchQuery.isLoading ? (
        <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />
      ) : branchQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("branches.loadErrorTitle")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{branchQuery.error.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !branch ? (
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
          <div className="space-y-4 lg:col-span-5">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>{t("detailNav.overview")}</CardTitle>
              </CardHeader>
              <CardContent>
                <DetailSummaryGrid>
                  <DetailField label={t("table.code")} value={branch.code} mono />
                  <DetailField
                    label={t("table.status")}
                    value={<StatusBadge status={branch.isActive ? "ACTIVE" : "INACTIVE"} />}
                  />
                  <DetailField
                    label={t("common.default")}
                    value={
                      branch.isDefault ? (
                        <StatusBadge status="ACTIVE" label={t("common.default")} />
                      ) : (
                        t("common.no")
                      )
                    }
                  />
                  <DetailField label={t("table.phone")} value={branch.phone ?? "—"} />
                  <DetailField
                    label={t("table.name")}
                    value={formatBilingualName(branch.name, branch.nameSecondary).combined}
                    fullWidth
                  />
                  <DetailField
                    label={t("branches.colAddress")}
                    value={branch.address ?? "—"}
                    fullWidth
                  />
                  <DetailField
                    label={t("detailNav.createdAt")}
                    value={formatDisplayDateTime(branch.createdAt, locale)}
                  />
                  <DetailField
                    label={t("detailNav.updatedAt")}
                    value={formatDisplayDateTime(branch.updatedAt, locale)}
                  />
                </DetailSummaryGrid>
              </CardContent>
            </Card>

            {canWrite && !branch.isDefault ? (
              <DetailActionSection title={t("detailNav.quickActions")}>
                {branch.isActive ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isActionPending}
                    onClick={() => setDefaultMutation.mutate(branch)}
                  >
                    {t("branches.setDefaultButton")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isActionPending}
                  onClick={() => toggleStatusMutation.mutate(branch)}
                >
                  {branch.isActive ? t("actions.deactivate") : t("actions.activate")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  data-testid="branches-delete-trigger"
                  disabled={isActionPending}
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteModalOpen(true);
                  }}
                >
                  {t("actions.delete")}
                </Button>
              </DetailActionSection>
            ) : null}
          </div>

          {canWrite ? (
            <Card variant="form" className="lg:col-span-7">
              <CardHeader>
                <CardTitle>{t("branches.editDrawerTitle")}</CardTitle>
                <CardDescription>{t("branches.editDrawerDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <BranchEditForm
                  key={`${branch.id}:${branch.updatedAt}`}
                  branch={branch}
                  returnTo={returnTo}
                  onUpdated={() => {
                    setFormError(null);
                    void branchQuery.refetch();
                  }}
                  onError={(message) => setFormError(message)}
                />
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      <ModalDialog
        open={deleteModalOpen && Boolean(branch)}
        onClose={closeDeleteModal}
        title={
          branch
            ? t("branches.deleteModalTitleWithCode", { code: branch.code })
            : t("actions.deleteBranch")
        }
        description={branch ? t("branches.deleteModalDesc", { name: branch.name }) : undefined}
        testId="branches-delete-modal"
      >
        <div className="space-y-3">
          <p className="erp-type-body text-[var(--text-secondary)]">
            {t("branches.deleteModalWarning")}
          </p>

          {deleteError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("branches.deleteErrorTitle")}</AlertTitle>
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={closeDeleteModal}
              disabled={deleteMutation.isPending || toggleStatusMutation.isPending}
            >
              {t("common.cancel")}
            </Button>
            {deleteError && branch && branch.isActive && !branch.isDefault ? (
              <Button
                type="button"
                variant="outline"
                disabled={toggleStatusMutation.isPending || deleteMutation.isPending}
                onClick={() => toggleStatusMutation.mutate(branch)}
              >
                {toggleStatusMutation.isPending
                  ? t("branches.deactivatingButton")
                  : t("branches.deactivateInsteadButton")}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="destructive"
              data-testid="branches-delete-confirm"
              disabled={!branch || deleteMutation.isPending || toggleStatusMutation.isPending}
              onClick={() => {
                if (branch) {
                  setDeleteError(null);
                  deleteMutation.mutate(branch);
                }
              }}
            >
              {deleteMutation.isPending ? t("actions.deleting") : t("actions.deleteBranch")}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
