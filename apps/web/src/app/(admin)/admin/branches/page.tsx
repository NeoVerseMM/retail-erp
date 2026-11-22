"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

export default function AdminBranchesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("branches.read");
  const canWrite = hasPermission("branches.write");

  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [nameSecondary, setNameSecondary] = useState("");
  const [address, setAddress] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: {
          query: { page: 1, limit: 50, sortOrder: "asc" },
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
          address: address.trim().length > 0 ? address.trim() : null,
          isDefault: false,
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
      setAddress("");
      setFormError(null);
      setCreateDrawerOpen(false);
      const message = `Created branch ${created.code} — ${created.name}.`;
      setFormSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["branches"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-branches"] });
    },
    onError: (err) => {
      setFormSuccess(null);
      setFormError(err instanceof Error ? err.message : "Unable to create branch.");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!code.trim() || !name.trim()) {
      setFormError("Branch code and name are required.");
      return;
    }
    createMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="branches.read" />;
  }

  const branches = branchesQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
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
          <AlertTitle>Cannot create branch</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      {formSuccess ? (
        <Alert>
          <AlertTitle>Branch updated</AlertTitle>
          <AlertDescription>{formSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle id="branches-heading" className="flex items-center gap-2 text-base">
            <Building2 className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            <span>Branches ({branchesQuery.data?.meta.totalItems ?? branches.length})</span>
          </CardTitle>
          <CardDescription>
            Store counters and warehouse locations scoped to the active tenant workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {branchesQuery.isLoading ? (
            <TableSkeleton rows={4} columns={5} label={t.actions.loading} />
          ) : branchesQuery.error ? (
            <Alert variant="destructive">
              <AlertTitle>Unable to load branches</AlertTitle>
              <AlertDescription>{branchesQuery.error.message}</AlertDescription>
            </Alert>
          ) : branches.length === 0 ? (
            <EmptyState
              title={t.emptyStates.noRecords}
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
                    <th>Address</th>
                    <th>Default</th>
                    <th>{t.table.status}</th>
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
        <form onSubmit={handleSubmit} className="space-y-4">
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
            <Label htmlFor="branch-address">Address</Label>
            <Input
              id="branch-address"
              placeholder="Optional street address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </div>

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
    </div>
  );
}
