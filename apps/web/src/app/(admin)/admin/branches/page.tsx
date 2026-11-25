"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, MapPin, Plus, PowerOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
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

  const [editingBranch, setEditingBranch] = useState<BranchItem | null>(null);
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
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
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
        throw new Error(extractApiErrorMessage(error, "Unable to create branch."));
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
      const message = `Created branch ${created.code} — ${created.name}.`;
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(err instanceof Error ? err.message : "Unable to create branch.");
    },
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editingBranch) {
        throw new Error("No branch selected for update.");
      }
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: editingBranch.id } },
        body: {
          name: editName.trim(),
          nameSecondary: editNameSecondary.trim().length > 0 ? editNameSecondary.trim() : null,
          phone: editPhone.trim().length > 0 ? editPhone.trim() : null,
          address: editAddress.trim().length > 0 ? editAddress.trim() : null,
          ...(editingBranch.isActive && !editingBranch.isDefault && editIsDefault
            ? { isDefault: true }
            : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update branch."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingBranch(null);
      setFormError(null);
      const message = `Updated branch ${updated.code} — ${updated.name}.`;
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(err instanceof Error ? err.message : "Unable to update branch.");
    },
  });

  const setDefaultMutation = useMutation({
    mutationFn: async (branch: BranchItem) => {
      const { data, error } = await apiClient.PATCH("/api/v1/branches/{id}", {
        params: { path: { id: branch.id } },
        body: { isDefault: true },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to assign default branch."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFormError(null);
      const message = `${updated.code} — ${updated.name} is now the default branch.`;
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(err instanceof Error ? err.message : "Unable to assign default branch.");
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
          extractApiErrorMessage(
            error,
            nextActive ? "Unable to activate branch." : "Unable to deactivate branch.",
          ),
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      setDeleteTarget(null);
      setDeleteError(null);
      setFormError(null);
      const message = updated.isActive
        ? `Activated branch ${updated.code} — ${updated.name}.`
        : `Deactivated branch ${updated.code} — ${updated.name}.`;
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : "Unable to update branch status.";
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
        throw new Error(extractApiErrorMessage(error, "Unable to delete branch."));
      }
      return branch;
    },
    onSuccess: (deleted) => {
      setDeleteTarget(null);
      setDeleteError(null);
      setFormError(null);
      const message = `Deleted branch ${deleted.code} — ${deleted.name}.`;
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void invalidateAllBranchQueries(queryClient);
    },
    onError: (err) => {
      setDeleteError(err instanceof Error ? err.message : "Unable to delete branch.");
    },
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!code.trim() || !name.trim()) {
      setFormError("Branch code and name are required.");
      return;
    }
    createMutation.mutate();
  }

  function openEditDrawer(branch: BranchItem): void {
    setFormError(null);
    setFormSuccess(null);
    setEditingBranch(branch);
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
      setFormError("Branch name is required.");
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
  const totalCount = branchesQuery.data?.meta?.totalItems ?? branches.length;
  const activeCount = branches.filter((b) => b.isActive).length;
  const inactiveCount = branches.filter((b) => !b.isActive).length;
  const defaultBranch = branches.find((b) => b.isDefault) ?? null;
  const isRowActionPending =
    setDefaultMutation.isPending || toggleStatusMutation.isPending || deleteMutation.isPending;

  return (
    <div className="space-y-4">
      <PageHeader
        compact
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
          <AlertTitle>Branch update failed</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      {formSuccess ? (
        <Alert>
          <AlertTitle>Branch updated</AlertTitle>
          <AlertDescription>{formSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel="Branches summary"
        items={[
          {
            id: "branches-total",
            label: "Total Locations",
            value: totalCount,
            detail: "Counters & warehouses",
            icon: <Building2 className="size-4" />,
            active: statusFilter === "",
            onClick: () => setStatusFilter(""),
          },
          {
            id: "branches-active",
            label: "Active Counters",
            value: activeCount,
            detail: "Open for POS & stock",
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
            active: statusFilter === "active",
            onClick: () => setStatusFilter((prev) => (prev === "active" ? "" : "active")),
          },
          {
            id: "branches-inactive",
            label: "Inactive",
            value: inactiveCount,
            detail: "Archived / paused",
            tone: inactiveCount > 0 ? "warning" : "neutral",
            icon: <PowerOff className="size-4" />,
            active: statusFilter === "inactive",
            onClick: () => setStatusFilter((prev) => (prev === "inactive" ? "" : "inactive")),
          },
          {
            id: "branches-default",
            label: "Default Counter",
            value: defaultBranch?.code ?? "—",
            detail: defaultBranch
              ? formatBilingualName(defaultBranch.name, defaultBranch.nameSecondary).primary
              : "None assigned",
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
              Branch Directory ({totalCount})
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Store counters and warehouse locations scoped to the active tenant workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: "", label: "All statuses" },
                { value: "active", label: "Active only" },
                { value: "inactive", label: "Inactive only" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.label}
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
          searchPlaceholder="Search by branch code or name..."
          searchLabel="Search branches"
          summaryText={`${totalCount} branches`}
        />

        <CardContent className="p-0">
          {branchesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={canWrite ? 7 : 6} label={t.actions.loading} />
            </div>
          ) : branchesQuery.error ? (
            <div className="p-4">
              <Alert variant="destructive">
                <AlertTitle>Unable to load branches</AlertTitle>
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
            <ResponsiveTableWrapper headingId="branches-heading" mode="scroll" flush stickyHeader>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t.table.code}</th>
                    <th className="min-w-[180px]">{t.table.name}</th>
                    <th>{t.table.phone}</th>
                    <th className="min-w-[180px]">Address</th>
                    <th>Default</th>
                    <th>{t.table.status}</th>
                    {canWrite ? <th className="text-end">{t.table.actions}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {branches.map((branch) => {
                    const label = formatBilingualName(branch.name, branch.nameSecondary);
                    return (
                      <tr key={branch.id}>
                        <td data-label={t.table.code} className="font-mono text-xs font-semibold">
                          {branch.code}
                        </td>
                        <td data-label={t.table.name} className="min-w-[180px]">
                          <div className="font-medium text-[var(--text-primary)]">
                            {label.primary}
                          </div>
                          {label.secondary ? (
                            <div className="font-myanmar text-xs leading-relaxed text-[var(--text-muted)]">
                              {label.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td
                          data-label={t.table.phone}
                          className="font-mono text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                        >
                          {branch.phone ?? "—"}
                        </td>
                        <td
                          data-label="Address"
                          className="min-w-[180px] text-xs text-[var(--text-secondary)]"
                        >
                          {branch.address ?? "—"}
                        </td>
                        <td data-label="Default">
                          {branch.isDefault ? (
                            <StatusBadge status="ACTIVE" label="Default" />
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">No</span>
                          )}
                        </td>
                        <td data-label={t.table.status}>
                          <StatusBadge
                            status={branch.isActive ? "ACTIVE" : "INACTIVE"}
                            label={branch.isActive ? t.common.active : t.common.inactive}
                          />
                        </td>
                        {canWrite ? (
                          <td data-label={t.table.actions} className="whitespace-nowrap text-end">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openEditDrawer(branch)}
                              >
                                {t.actions.edit}
                              </Button>
                              {branch.isActive && !branch.isDefault ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={isRowActionPending}
                                  onClick={() => setDefaultMutation.mutate(branch)}
                                >
                                  Set Default
                                </Button>
                              ) : null}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={branch.isDefault || isRowActionPending}
                                title={
                                  branch.isDefault
                                    ? "Assign another active branch as default first"
                                    : undefined
                                }
                                onClick={() => toggleStatusMutation.mutate(branch)}
                              >
                                {branch.isActive ? "Deactivate" : "Activate"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                                disabled={branch.isDefault || isRowActionPending}
                                title={
                                  branch.isDefault
                                    ? "Assign another active branch as default first"
                                    : undefined
                                }
                                onClick={() => openDeleteModal(branch)}
                              >
                                {t.actions.delete}
                              </Button>
                            </div>
                          </td>
                        ) : null}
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
        title="Add Branch"
        description="Create an additional shop counter or warehouse location."
        testId="branches-create-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreateDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" form="branches-create-form" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create Branch"}
            </Button>
          </div>
        }
      >
        <form id="branches-create-form" onSubmit={handleCreateSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="branch-code">Code</Label>
            <Input
              id="branch-code"
              placeholder="NORTH"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="branch-name">Branch name</Label>
            <Input
              id="branch-name"
              placeholder="North Showroom"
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
              placeholder="Optional branch contact phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="branch-address">Address</Label>
            <Input
              id="branch-address"
              placeholder="Optional street address"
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
            <span>Set as default branch</span>
          </label>
        </form>
      </SlideOverDrawer>

      <SlideOverDrawer
        open={Boolean(editingBranch)}
        onClose={() => setEditingBranch(null)}
        title={editingBranch ? `Edit Branch — ${editingBranch.code}` : "Edit Branch"}
        description="Update branch details, contact phone, address, or default counter assignment."
        testId="branches-edit-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditingBranch(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" form="branches-edit-form" disabled={editMutation.isPending}>
              {editMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        }
      >
        <form id="branches-edit-form" onSubmit={handleEditSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-branch-code">Code</Label>
            <Input id="edit-branch-code" value={editingBranch?.code ?? ""} disabled />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-branch-name">Branch name</Label>
            <Input
              id="edit-branch-name"
              placeholder="Main Electrical Shop"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-branch-name-secondary">{t.common.secondaryNameLabel}</Label>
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
              placeholder="Optional branch contact phone"
              value={editPhone}
              onChange={(event) => setEditPhone(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-branch-address">Address</Label>
            <Input
              id="edit-branch-address"
              placeholder="Optional street address"
              value={editAddress}
              onChange={(event) => setEditAddress(event.target.value)}
            />
          </div>

          {editingBranch && editingBranch.isActive && !editingBranch.isDefault ? (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Checkbox
                id="edit-branch-is-default"
                checked={editIsDefault}
                onChange={(event) => setEditIsDefault(event.target.checked)}
              />
              <span>Set as default branch</span>
            </label>
          ) : null}
        </form>
      </SlideOverDrawer>

      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={closeDeleteModal}
        title={deleteTarget ? `Delete Branch ${deleteTarget.code}?` : "Delete Branch"}
        description={
          deleteTarget
            ? `${deleteTarget.name} — Unused branches with zero inventory, sales, purchases, payments, expenses, number sequences, or staff assignments will be permanently removed.`
            : undefined
        }
        testId="branches-delete-modal"
      >
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            If this branch already has shop records or transaction history, permanent deletion will
            be blocked to protect audit and ledger integrity; you can deactivate it instead.
          </p>

          {deleteError ? (
            <Alert variant="destructive">
              <AlertTitle>Cannot delete branch</AlertTitle>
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
                {toggleStatusMutation.isPending ? "Deactivating..." : "Deactivate Branch Instead"}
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
              {deleteMutation.isPending ? "Deleting..." : "Delete Branch"}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
