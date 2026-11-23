"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  const isRowActionPending =
    setDefaultMutation.isPending || toggleStatusMutation.isPending || deleteMutation.isPending;

  return (
    <div className="space-y-3">
      <PageHeader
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

      <FilterToolbar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search by branch code or name..."
        searchLabel="Search branches"
        summaryText={`${totalCount} branches`}
        filters={
          <select
            aria-label="Filter by branch status"
            className={SELECT_FIELD_CLASSNAME}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as BranchStatusFilter)}
          >
            <option value="">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle id="branches-heading" className="flex items-center gap-2 text-base">
            <Building2 className="size-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Branches ({totalCount})</span>
          </CardTitle>
          <CardDescription>
            Store counters and warehouse locations scoped to the active tenant workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {branchesQuery.isLoading ? (
            <TableSkeleton rows={4} columns={canWrite ? 7 : 6} label={t.actions.loading} />
          ) : branchesQuery.error ? (
            <Alert variant="destructive">
              <AlertTitle>Unable to load branches</AlertTitle>
              <AlertDescription>{branchesQuery.error.message}</AlertDescription>
            </Alert>
          ) : branches.length === 0 ? (
            <EmptyState
              title={t.emptyStates.noRecords}
              description={t.emptyStates.tryDifferentFilter}
              actionLabel={canWrite ? t.actions.newBranch : undefined}
              onAction={canWrite ? () => setCreateDrawerOpen(true) : undefined}
            />
          ) : (
            <ResponsiveTableWrapper headingId="branches-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t.table.code}</th>
                    <th>{t.table.name}</th>
                    <th>{t.table.phone}</th>
                    <th>Address</th>
                    <th>Default</th>
                    <th>{t.table.status}</th>
                    {canWrite ? <th>{t.table.actions}</th> : null}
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
                        <td data-label={t.table.name}>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {label.primary}
                          </div>
                          {label.secondary ? (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {label.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td
                          data-label={t.table.phone}
                          className="font-mono text-xs whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-300"
                        >
                          {branch.phone ?? "—"}
                        </td>
                        <td
                          data-label="Address"
                          className="text-xs text-slate-600 dark:text-slate-300"
                        >
                          {branch.address ?? "—"}
                        </td>
                        <td data-label="Default">
                          {branch.isDefault ? (
                            <StatusBadge status="ACTIVE" label="Default" />
                          ) : (
                            <span className="text-xs text-slate-500 dark:text-slate-400">No</span>
                          )}
                        </td>
                        <td data-label={t.table.status}>
                          <StatusBadge
                            status={branch.isActive ? "ACTIVE" : "INACTIVE"}
                            label={branch.isActive ? t.common.active : t.common.inactive}
                          />
                        </td>
                        {canWrite ? (
                          <td data-label={t.table.actions}>
                            <div className="flex flex-wrap items-center gap-1.5">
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
                                className="text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400 dark:hover:bg-red-950/40 dark:hover:text-red-300"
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
      >
        <form onSubmit={handleCreateSubmit} className="space-y-3">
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

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input
              id="branch-is-default"
              type="checkbox"
              checked={createIsDefault}
              onChange={(event) => setCreateIsDefault(event.target.checked)}
              className="size-4 rounded border-slate-300 text-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-600 dark:text-blue-400 dark:focus-visible:ring-blue-400"
            />
            <span>Set as default branch</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Creating..." : "Create Branch"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>

      <SlideOverDrawer
        open={Boolean(editingBranch)}
        onClose={() => setEditingBranch(null)}
        title={editingBranch ? `Edit Branch — ${editingBranch.code}` : "Edit Branch"}
        description="Update branch details, contact phone, address, or default counter assignment."
        testId="branches-edit-drawer"
      >
        <form onSubmit={handleEditSubmit} className="space-y-3">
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
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input
                id="edit-branch-is-default"
                type="checkbox"
                checked={editIsDefault}
                onChange={(event) => setEditIsDefault(event.target.checked)}
                className="size-4 rounded border-slate-300 text-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-slate-600 dark:text-blue-400 dark:focus-visible:ring-blue-400"
              />
              <span>Set as default branch</span>
            </label>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditingBranch(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={editMutation.isPending}>
              {editMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </div>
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
          <p className="text-sm text-slate-600 dark:text-slate-300">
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
