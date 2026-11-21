"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

export default function AdminBranchesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [nameSecondary, setNameSecondary] = useState("");
  const [address, setAddress] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches"],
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
    onSuccess: () => {
      setCode("");
      setName("");
      setNameSecondary("");
      setAddress("");
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ["branches"] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : "Unable to create branch.");
    },
  });

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    if (code.trim().length < 2 || name.trim().length < 2) {
      setFormError("Branch code and name must each be at least 2 characters.");
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          {t.pages.branches.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {t.pages.branches.subtitle}
        </p>
      </div>

      {hasPermission("branches.write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add Branch</CardTitle>
            <CardDescription>
              Create an additional shop counter or warehouse location.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {formError ? (
              <Alert variant="destructive" className="mb-4">
                <AlertTitle>Cannot create branch</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            <form
              onSubmit={handleCreateSubmit}
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
            >
              <div className="space-y-1.5">
                <Label htmlFor="branch-code">Code</Label>
                <Input
                  id="branch-code"
                  placeholder="NORTH"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="branch-name">Branch name</Label>
                <Input
                  id="branch-name"
                  placeholder="North Showroom"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="branch-name-secondary">{t.common.secondaryNameLabel}</Label>
                <Input
                  id="branch-name-secondary"
                  className="font-myanmar"
                  placeholder={t.common.secondaryNamePlaceholder}
                  value={nameSecondary}
                  onChange={(e) => setNameSecondary(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="branch-address">Address</Label>
                <Input
                  id="branch-address"
                  placeholder="Optional street address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create Branch"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle id="branches-table-heading" className="text-base">
            Configured Branches
          </CardTitle>
        </CardHeader>
        <CardContent>
          {branchesQuery.isLoading ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">Loading branches...</p>
          ) : branchesQuery.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>{branchesQuery.error.message}</AlertDescription>
            </Alert>
          ) : (
            <ResponsiveTableWrapper headingId="branches-table-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Code</th>
                    <th scope="col">Name</th>
                    <th scope="col">Default</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {branchesQuery.data?.data.map((branch) => {
                    const label = formatBilingualName(branch.name, branch.nameSecondary);
                    return (
                      <tr key={branch.id}>
                        <td data-label="Code" className="font-mono text-xs font-semibold">
                          {branch.code}
                        </td>
                        <td data-label="Name">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {label.primary}
                          </div>
                          {label.secondary ? (
                            <div className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                              {label.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td data-label="Default" className="text-slate-600 dark:text-slate-300">
                          {branch.isDefault ? "Yes" : "No"}
                        </td>
                        <td data-label="Status" className="text-slate-600 dark:text-slate-300">
                          {branch.isActive ? t.common.active : t.common.inactive}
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
    </div>
  );
}
