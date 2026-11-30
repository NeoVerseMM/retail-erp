"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, MapPin, Plus, PowerOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { BRANCH_QUERY_KEYS, invalidateAllBranchQueries } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type BranchItem = components["schemas"]["BranchItemDto"];
type BranchStatusFilter = "" | "active" | "inactive";

export default function AdminBranchesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const br = t.modules.branches;
  const { pushToast } = useToast();

  const canRead = hasPermission("branches.read");
  const canWrite = hasPermission("branches.write");

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<BranchStatusFilter>("");

  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [nameSecondary, setNameSecondary] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [createIsDefault, setCreateIsDefault] = useState(false);

  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editNameSecondary, setEditNameSecondary] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editIsDefault, setEditIsDefault] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<BranchItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: [...BRANCH_QUERY_KEYS.list, { search: searchTerm.trim(), status: statusFilter }],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            search: searchTerm.trim() || undefined,
            isActive: statusFilter === "" ? undefined : statusFilter === "active",
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, br.loadError));
      }
      return data;
    },
  });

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
        throw new Error(extractApiErrorMessage(error, br.createError));
      }
      return data;
    },
    onSuccess: (created) => {
      setCode("");
      setName("");
      setNameSecondary("");
      setPhone("");
      setAddress("");
      setCreateIsDefault(false);
      setFormError(null);
      setCreateDrawerOpen(false);
      const message = formatMessage(br.createdToast, {
        code: created.code,
        name: created.name,
      });
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(err instanceof Error ? err.message : br.createError);
    },
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      const target = (branchesQuery.data?.data ?? []).find((b) => b.id === editingBranchId) ?? null;
      if (!target) {
        throw new Error(br.noBranchSelected);
      }
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: target.id } },
        body: {
          name: editName.trim(),
          nameSecondary: editNameSecondary.trim().length > 0 ? editNameSecondary.trim() : null,
          phone: editPhone.trim().length > 0 ? editPhone.trim() : null,
          address: editAddress.trim().length > 0 ? editAddress.trim() : null,
          ...(target.isActive && !target.isDefault && editIsDefault ? { isDefault: true } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, br.updateError));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingBranchId(null);
      setFormError(null);
      const message = formatMessage(br.updatedToast, {
        code: updated.code,
        name: updated.name,
      });
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(err instanceof Error ? err.message : br.updateError);
    },
  });

  const setDefaultMutation = useMutation({
    mutationFn: async (branch: BranchItem) => {
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: branch.id } },
        body: { isDefault: true },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, br.assignDefaultError));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFormError(null);
      const message = formatMessage(br.assignedDefaultToast, {
        code: updated.code,
        name: updated.name,
      });
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(err instanceof Error ? err.message : br.assignDefaultError);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (branch: BranchItem) => {
      const nextActive = !branch.isActive;
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: branch.id } },
        body: { isActive: nextActive },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, nextActive ? br.activateError : br.deactivateError),
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      setDeleteTarget(null);
      setDeleteError(null);
      setFormError(null);
      const message = formatMessage(updated.isActive ? br.activatedToast : br.deactivatedToast, {
        code: updated.code,
        name: updated.name,
      });
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : br.statusUpdateError;
      if (deleteTarget) {
        setDeleteError(message);
      } else {
        setFormSuccess(null);
        setFormError(message);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (branch: BranchItem) => {
      const { error } = await apiClient.DELETE("/api/v1/branches/{id}", {
        params: { path: { id: branch.id } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, br.deleteError));
      }
      return branch;
    },
    onSuccess: (deleted) => {
      setDeleteTarget(null);
      setDeleteError(null);
      setEditingBranchId((prev) => (prev === deleted.id ? null : prev));
      setFormError(null);
      const message = formatMessage(br.deletedToast, {
        code: deleted.code,
        name: deleted.name,
      });
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setDeleteError(err instanceof Error ? err.message : br.deleteError);
    },
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!code.trim() || !name.trim()) {
      setFormError(br.codeNameRequired);
      return;
    }
    createMutation.mutate();
  }

  function openEditDrawer(branch: BranchItem): void {
    setFormError(null);
    setFormSuccess(null);
    setEditingBranchId(branch.id);
    setEditName(branch.name);
    setEditNameSecondary(branch.nameSecondary ?? "");
    setEditPhone(branch.phone ?? "");
    setEditAddress(branch.address ?? "");
    setEditIsDefault(branch.isDefault);
  }

  function handleEditSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!editName.trim()) {
      setFormError(br.nameRequired);
      return;
    }
    editMutation.mutate();
  }

  function openDeleteModal(branch: BranchItem): void {
    setDeleteError(null);
    setDeleteTarget(branch);
  }

  function closeDeleteModal(): void {
    if (deleteMutation.isPending || toggleStatusMutation.isPending) {
      return;
    }
    setDeleteTarget(null);
    setDeleteError(null);
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="branches.read" />;
  }

  const branches = branchesQuery.data?.data ?? [];
  const editingBranch = editingBranchId
    ? (branches.find((b) => b.id === editingBranchId) ?? null)
    : null;
  const totalCount = branchesQuery.data?.meta?.totalItems ?? branches.length;
  const activeCount = branches.filter((b) => b.isActive).length;
  const inactiveCount = branches.filter((b) => !b.isActive).length;
  const defaultBranch = branches.find((b) => b.isDefault) ?? null;
  const isRowActionPending =
    setDefaultMutation.isPending || toggleStatusMutation.isPending || deleteMutation.isPending;

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t.domains.admin}
        title={t.pages.branches.title}
        subtitle={t.pages.branches.subtitle}
        actions={
          canWrite ? (
            <Button
              type="button"
              size="sm"
              data-testid="branches-new-button"
              onClick={() => setCreateDrawerOpen(true)}
              className="gap-1.5"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{t.actions.newBranch}</span>
            </Button>
          ) : null
        }
      />

      {formError ? (
        <Alert variant="destructive">
          <AlertTitle>{br.errorTitle}</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      {formSuccess ? (
        <Alert>
          <AlertTitle>{br.successTitle}</AlertTitle>
          <AlertDescription>{formSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={br.metricStripAria}
        items={[
          {
            id: "branches-total",
            label: br.metricTotalLabel,
            value: totalCount,
            detail: br.metricTotalDetail,
            icon: <Building2 className="size-4" />,
            active: statusFilter === "",
            onClick: () => setStatusFilter(""),
          },
          {
            id: "branches-active",
            label: br.metricActiveLabel,
            value: activeCount,
            detail: br.metricActiveDetail,
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
            active: statusFilter === "active",
            onClick: () => setStatusFilter((prev) => (prev === "active" ? "" : "active")),
          },
          {
            id: "branches-inactive",
            label: t.common.inactive,
            value: inactiveCount,
            detail: br.metricInactiveDetail,
            tone: inactiveCount > 0 ? "warning" : "neutral",
            icon: <PowerOff className="size-4" />,
            active: statusFilter === "inactive",
            onClick: () => setStatusFilter((prev) => (prev === "inactive" ? "" : "inactive")),
          },
          {
            id: "branches-default",
            label: br.metricDefaultLabel,
            value: defaultBranch?.code ?? "—",
            detail: defaultBranch
              ? formatBilingualName(defaultBranch.name, defaultBranch.nameSecondary).primary
              : br.noneAssigned,
            tone: "accent",
            icon: <MapPin className="size-4" />,
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
          <div>
            <h2
              id="branches-heading"
              className="text-sm font-semibold text-[var(--text-primary)] sm:text-base"
            >
              {formatMessage(br.directoryHeading, { count: totalCount })}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">{br.directorySubheading}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: "", label: br.filterAll },
                { value: "active", label: br.filterActive },
                { value: "inactive", label: br.filterInactive },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value || "all"}
                type="button"
                aria-pressed={statusFilter === opt.value}
                onClick={() => setStatusFilter(opt.value)}
                className="erp-chip"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          searchPlaceholder={br.searchPlaceholder}
          searchLabel={br.searchLabel}
          summaryText={formatMessage(br.summaryCount, { count: totalCount })}
        />

        <CardContent className="p-0">
          {branchesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={canWrite ? 7 : 6} label={t.actions.loading} />
            </div>
          ) : branchesQuery.error ? (
            <div className="p-4">
              <Alert variant="destructive">
                <AlertTitle>{br.loadErrorTitle}</AlertTitle>
                <AlertDescription>{branchesQuery.error.message}</AlertDescription>
              </Alert>
            </div>
          ) : branches.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t.emptyStates.noRecords}
                description={t.emptyStates.tryDifferentFilter}
                actionLabel={canWrite ? t.actions.newBranch : undefined}
                onAction={canWrite ? () => setCreateDrawerOpen(true) : undefined}
              />
            </div>
          ) : (
            <ResponsiveTableWrapper headingId="branches-heading" mode="stack" flush stickyHeader>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t.table.code}</th>
                    <th className="min-w-[140px]">{t.table.name}</th>
                    <th>{t.table.phone}</th>
                    <th className="min-w-[140px]">{br.colAddress}</th>
                    <th>{br.colDefault}</th>
                    <th>{t.table.status}</th>
                    <th className="w-8" aria-label={t.actions.viewDetails} />
                  </tr>
                </thead>
                <tbody>
                  {branches.map((branch) => {
                    const label = formatBilingualName(branch.name, branch.nameSecondary);
                    return (
                      <tr
                        key={branch.id}
                        className="erp-row-clickable"
                        data-selected={editingBranchId === branch.id ? "true" : undefined}
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            openEditDrawer(branch);
                          }
                        }}
                      >
                        <td
                          data-label={t.table.code}
                          className="font-mono text-xs font-semibold whitespace-nowrap"
                        >
                          {branch.code}
                        </td>
                        <td data-label={t.table.name} data-stack-primary className="min-w-[140px]">
                          <div className="min-w-0">
                            <div
                              className="erp-cell-clamp font-medium text-[var(--text-primary)]"
                              title={label.primary}
                            >
                              {label.primary}
                            </div>
                            {label.secondary ? (
                              <div
                                className="font-myanmar erp-cell-clamp text-[11px] text-[var(--text-muted)]"
                                title={label.secondary}
                              >
                                {label.secondary}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td
                          data-label={t.table.phone}
                          className="font-mono text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                        >
                          {branch.phone ?? "—"}
                        </td>
                        <td
                          data-label={br.colAddress}
                          className="min-w-[140px] max-w-[240px] text-xs text-[var(--text-secondary)]"
                        >
                          <span className="erp-cell-clamp" title={branch.address ?? undefined}>
                            {branch.address ?? "—"}
                          </span>
                        </td>
                        <td data-label={br.colDefault}>
                          {branch.isDefault ? (
                            <StatusBadge status="ACTIVE" label={br.defaultBadge} />
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">{br.noLabel}</span>
                          )}
                        </td>
                        <td data-label={t.table.status}>
                          <StatusBadge
                            status={branch.isActive ? "ACTIVE" : "INACTIVE"}
                            label={branch.isActive ? t.common.active : t.common.inactive}
                          />
                        </td>
                        <RowChevronCell
                          label={`${t.actions.viewDetails}: ${branch.code}`}
                          onOpen={() => openEditDrawer(branch)}
                          dataLabel={t.actions.viewDetails}
                        />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>

      <SlideOverDrawer
        open={createDrawerOpen}
        onClose={() => setCreateDrawerOpen(false)}
        title={br.addDrawerTitle}
        description={br.addDrawerDesc}
        testId="branches-create-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreateDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" form="branches-create-form" disabled={createMutation.isPending}>
              {createMutation.isPending ? br.creatingButton : br.createButton}
            </Button>
          </div>
        }
      >
        <form id="branches-create-form" onSubmit={handleCreateSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="branch-code">{t.table.code}</Label>
            <Input
              id="branch-code"
              placeholder="NORTH"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="branch-name">{br.branchNameLabel}</Label>
            <Input
              id="branch-name"
              placeholder={br.branchNamePlaceholder}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="branch-name-secondary">{t.common.secondaryNameLabel}</Label>
            <Input
              id="branch-name-secondary"
              placeholder={t.common.secondaryNamePlaceholder}
              value={nameSecondary}
              onChange={(event) => setNameSecondary(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="branch-phone">{t.table.phone}</Label>
            <Input
              id="branch-phone"
              placeholder={br.phonePlaceholder}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="branch-address">{br.colAddress}</Label>
            <Input
              id="branch-address"
              placeholder={br.addressPlaceholder}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-secondary)]">
            <Checkbox
              id="branch-is-default"
              checked={createIsDefault}
              onChange={(event) => setCreateIsDefault(event.target.checked)}
            />
            <span>{br.setAsDefaultLabel}</span>
          </label>
        </form>
      </SlideOverDrawer>

      <SlideOverDrawer
        open={Boolean(editingBranch)}
        onClose={() => setEditingBranchId(null)}
        title={
          editingBranch
            ? formatMessage(br.editDrawerTitleWithCode, { code: editingBranch.code })
            : br.editDrawerTitle
        }
        description={br.editDrawerDesc}
        testId="branches-edit-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingBranchId(null)}
            >
              {canWrite ? t.common.cancel : t.common.close}
            </Button>
            {canWrite ? (
              <Button
                type="submit"
                size="sm"
                form="branches-edit-form"
                disabled={editMutation.isPending}
              >
                {editMutation.isPending ? br.savingButton : br.saveChangesButton}
              </Button>
            ) : null}
          </div>
        }
      >
        {editingBranch ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={t.table.code} value={editingBranch.code} mono />
              <DetailField
                label={t.table.status}
                value={
                  <StatusBadge
                    status={editingBranch.isActive ? "ACTIVE" : "INACTIVE"}
                    label={editingBranch.isActive ? t.common.active : t.common.inactive}
                  />
                }
              />
              <DetailField
                label={br.colDefault}
                value={
                  editingBranch.isDefault ? (
                    <StatusBadge status="ACTIVE" label={br.defaultBadge} />
                  ) : (
                    br.noLabel
                  )
                }
              />
              <DetailField label={t.table.phone} value={editingBranch.phone ?? "—"} mono />
              {!canWrite ? (
                <>
                  <DetailField
                    label={t.table.name}
                    value={
                      formatBilingualName(editingBranch.name, editingBranch.nameSecondary).primary
                    }
                    fullWidth
                  />
                  <DetailField
                    label={br.colAddress}
                    value={editingBranch.address ?? "—"}
                    fullWidth
                  />
                </>
              ) : null}
            </DetailSummaryGrid>

            {canWrite ? (
              <>
                {!editingBranch.isDefault ? (
                  <DetailActionSection title={t.common.availableActions}>
                    {editingBranch.isActive ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isRowActionPending}
                        onClick={() => setDefaultMutation.mutate(editingBranch)}
                      >
                        {br.setDefaultButton}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isRowActionPending}
                      onClick={() => toggleStatusMutation.mutate(editingBranch)}
                    >
                      {editingBranch.isActive ? br.deactivateButton : br.activateButton}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={isRowActionPending}
                      onClick={() => openDeleteModal(editingBranch)}
                    >
                      {t.actions.delete}
                    </Button>
                  </DetailActionSection>
                ) : null}

                <form id="branches-edit-form" onSubmit={handleEditSubmit} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-branch-code">{t.table.code}</Label>
                    <Input id="edit-branch-code" value={editingBranch.code} disabled />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-branch-name">{br.branchNameLabel}</Label>
                    <Input
                      id="edit-branch-name"
                      placeholder={br.editNamePlaceholder}
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-branch-name-secondary">
                      {t.common.secondaryNameLabel}
                    </Label>
                    <Input
                      id="edit-branch-name-secondary"
                      placeholder={t.common.secondaryNamePlaceholder}
                      value={editNameSecondary}
                      onChange={(event) => setEditNameSecondary(event.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-branch-phone">{t.table.phone}</Label>
                    <Input
                      id="edit-branch-phone"
                      placeholder={br.phonePlaceholder}
                      value={editPhone}
                      onChange={(event) => setEditPhone(event.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-branch-address">{br.colAddress}</Label>
                    <Input
                      id="edit-branch-address"
                      placeholder={br.addressPlaceholder}
                      value={editAddress}
                      onChange={(event) => setEditAddress(event.target.value)}
                    />
                  </div>

                  {editingBranch.isActive && !editingBranch.isDefault ? (
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-secondary)]">
                      <Checkbox
                        id="edit-branch-is-default"
                        checked={editIsDefault}
                        onChange={(event) => setEditIsDefault(event.target.checked)}
                      />
                      <span>{br.setAsDefaultLabel}</span>
                    </label>
                  ) : null}
                </form>
              </>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={closeDeleteModal}
        title={
          deleteTarget
            ? formatMessage(br.deleteModalTitleWithCode, { code: deleteTarget.code })
            : br.deleteModalTitle
        }
        description={
          deleteTarget ? formatMessage(br.deleteModalDesc, { name: deleteTarget.name }) : undefined
        }
        testId="branches-delete-modal"
      >
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">{br.deleteModalWarning}</p>

          {deleteError ? (
            <Alert variant="destructive">
              <AlertTitle>{br.deleteErrorTitle}</AlertTitle>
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
              {t.common.cancel}
            </Button>
            {deleteError && deleteTarget && deleteTarget.isActive && !deleteTarget.isDefault ? (
              <Button
                type="button"
                variant="outline"
                disabled={toggleStatusMutation.isPending || deleteMutation.isPending}
                onClick={() => toggleStatusMutation.mutate(deleteTarget)}
              >
                {toggleStatusMutation.isPending
                  ? br.deactivatingButton
                  : br.deactivateInsteadButton}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="destructive"
              disabled={!deleteTarget || deleteMutation.isPending || toggleStatusMutation.isPending}
              onClick={() => {
                if (deleteTarget) {
                  setDeleteError(null);
                  deleteMutation.mutate(deleteTarget);
                }
              }}
            >
              {deleteMutation.isPending ? br.deletingButton : br.deleteButton}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
