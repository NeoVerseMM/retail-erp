"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PageHeader, QueryErrorState, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { useToast } from "@/providers/toast-provider";

type PlatformPlanDto = components["schemas"]["PlatformPlanDto"];

export default function PlatformPlansPage() {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const { pushToast } = useToast();

  // Create plan form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [monthlyPrice, setMonthlyPrice] = useState("49000");
  const [annualPrice, setAnnualPrice] = useState("");
  const [maxBranches, setMaxBranches] = useState("3");
  const [maxUsers, setMaxUsers] = useState("15");
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit plan state
  const [editingPlan, setEditingPlan] = useState<PlatformPlanDto | null>(null);
  const [editName, setEditName] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editAnnualPrice, setEditAnnualPrice] = useState("");
  const [editBranches, setEditBranches] = useState("");
  const [editUsers, setEditUsers] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);

  const plansQuery = useQuery({
    queryKey: ["platform", "plans"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/plans");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadPlansError")));
      }
      return data;
    },
  });

  const overviewQuery = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/overview");
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const subscribersByPlanId = new Map(
    (overviewQuery.data?.planBreakdown ?? []).map((p) => [p.planId, p.activeSubscribers]),
  );

  const createPlanMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/platform/plans", {
        body: {
          code: code.trim().toLowerCase(),
          name: name.trim(),
          monthlyPrice: monthlyPrice.trim(),
          ...(annualPrice.trim() ? { annualPrice: annualPrice.trim() } : {}),
          maxBranches: Number.parseInt(maxBranches, 10),
          maxUsers: Number.parseInt(maxUsers, 10),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.createPlanError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setCreateError(null);
      setCode("");
      setName("");
      setAnnualPrice("");
      pushToast({
        title: t("platform.planCreatedToast", { name: created.name }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["platform"] });
    },
    onError: (err) => {
      setCreateError(err instanceof Error ? err.message : t("platform.createPlanError"));
    },
  });

  const updatePlanMutation = useMutation({
    mutationFn: async () => {
      if (!editingPlan) {
        throw new Error(t("platform.updatePlanError"));
      }
      const { data, error } = await apiClient.PATCH("/api/v1/platform/plans/{id}", {
        params: { path: { id: editingPlan.id } },
        body: {
          name: editName.trim(),
          monthlyPrice: editPrice.trim(),
          annualPrice: editAnnualPrice.trim() ? editAnnualPrice.trim() : null,
          maxBranches: Number.parseInt(editBranches, 10),
          maxUsers: Number.parseInt(editUsers, 10),
          isActive: editActive,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.updatePlanError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditError(null);
      setEditingPlan(null);
      pushToast({
        title: t("platform.planUpdatedToast", { name: updated.name }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["platform"] });
    },
    onError: (err) => {
      setEditError(err instanceof Error ? err.message : t("platform.updatePlanError"));
    },
  });

  function beginEdit(plan: PlatformPlanDto): void {
    setEditingPlan(plan);
    setEditName(plan.name);
    setEditPrice(plan.monthlyPrice);
    setEditAnnualPrice(plan.annualPrice ?? "");
    setEditBranches(String(plan.maxBranches));
    setEditUsers(String(plan.maxUsers));
    setEditActive(plan.isActive);
    setEditError(null);
  }

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setCreateError(null);
    createPlanMutation.mutate();
  }

  function handleEditSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setEditError(null);
    updatePlanMutation.mutate();
  }

  return (
    <div className="space-y-4" data-testid="platform-plans-page">
      <PageHeader
        compact
        eyebrow={t("platform.consoleTitle")}
        title={t("platform.plansTitle")}
        subtitle={t("platform.plansSubtitle")}
      />

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        <Card variant="worklist" className="lg:col-span-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
              <span>{t("platform.existingPlansTitle")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {plansQuery.isLoading ? (
              <TableSkeleton rows={4} columns={5} label={t("actions.loading")} />
            ) : plansQuery.isError ? (
              <QueryErrorState
                title={t("errors.operationFailed")}
                error={plansQuery.error}
                fallbackMessage={t("platform.loadPlansError")}
                onRetry={() => void plansQuery.refetch()}
              />
            ) : (
              <ResponsiveTableWrapper headingId="platform-plans-heading" mode="stack" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("platform.colPlanName")}</th>
                      <th className="text-right">{t("platform.colMonthlyPrice")}</th>
                      <th className="text-right">{t("platform.colQuotas")}</th>
                      <th className="text-right">{t("platform.subscribersLabel")}</th>
                      <th>{t("table.status")}</th>
                      <th className="w-20" />
                    </tr>
                  </thead>
                  <tbody>
                    {(plansQuery.data ?? []).map((plan) => (
                      <tr key={plan.id}>
                        <td data-label={t("platform.colPlanName")} data-stack-primary>
                          <p className="erp-type-table-cell font-semibold">{plan.name}</p>
                          <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                            {plan.code}
                          </p>
                        </td>
                        <td
                          data-label={t("platform.colMonthlyPrice")}
                          className="text-right font-medium tabular-nums"
                        >
                          <div>{formatMoneyDisplay(plan.monthlyPrice, 0, "MMK")}</div>
                          {plan.annualPrice ? (
                            <div className="erp-type-caption text-[var(--text-muted)]">
                              {t("platform.annualPriceInline", {
                                amount: formatMoneyDisplay(plan.annualPrice, 0, "MMK"),
                              })}
                            </div>
                          ) : null}
                        </td>
                        <td
                          data-label={t("platform.colQuotas")}
                          className="text-right tabular-nums text-[var(--text-secondary)]"
                        >
                          {t("platform.planLimitsSummary", {
                            branches: plan.maxBranches,
                            users: plan.maxUsers,
                          })}
                        </td>
                        <td
                          data-label={t("platform.subscribersLabel")}
                          className="text-right font-semibold tabular-nums"
                        >
                          {subscribersByPlanId.get(plan.id) ?? 0}
                        </td>
                        <td data-label={t("table.status")}>
                          <StatusBadge status={plan.isActive ? "ACTIVE" : "SUSPENDED"} />
                        </td>
                        <td>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => beginEdit(plan)}
                          >
                            <Pencil className="size-3" aria-hidden="true" />
                            <span>{t("actions.edit")}</span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-4">
          {editingPlan ? (
            <Card data-testid="platform-edit-plan-card">
              <CardHeader>
                <CardTitle>{t("platform.editPlanTitle", { code: editingPlan.code })}</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleEditSubmit} className="space-y-3">
                  {editError ? (
                    <Alert variant="destructive" role="alert">
                      <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                      <AlertDescription>{editError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="space-y-1">
                    <Label htmlFor="edit-plan-name">{t("platform.colPlanName")}</Label>
                    <Input
                      id="edit-plan-name"
                      required
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="edit-plan-price">{t("platform.colMonthlyPrice")}</Label>
                    <Input
                      id="edit-plan-price"
                      required
                      className="font-mono"
                      value={editPrice}
                      onChange={(event) => setEditPrice(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="edit-plan-annual-price">{t("platform.annualPriceLabel")}</Label>
                    <Input
                      id="edit-plan-annual-price"
                      className="font-mono"
                      placeholder={t("platform.annualPricePlaceholder")}
                      value={editAnnualPrice}
                      onChange={(event) => setEditAnnualPrice(event.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label htmlFor="edit-plan-branches">{t("platform.maxBranchesLabel")}</Label>
                      <Input
                        id="edit-plan-branches"
                        type="number"
                        min={1}
                        required
                        value={editBranches}
                        onChange={(event) => setEditBranches(event.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-plan-users">{t("platform.maxUsersLabel")}</Label>
                      <Input
                        id="edit-plan-users"
                        type="number"
                        min={1}
                        required
                        value={editUsers}
                        onChange={(event) => setEditUsers(event.target.value)}
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={editActive}
                      onChange={(event) => setEditActive(event.target.checked)}
                    />
                    <span>{t("platform.planActiveCheckboxLabel")}</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <Button type="submit" size="sm" disabled={updatePlanMutation.isPending}>
                      {updatePlanMutation.isPending ? t("actions.saving") : t("actions.save")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingPlan(null)}
                    >
                      {t("common.cancel")}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card data-testid="platform-create-plan-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>{t("platform.createPlanTitle")}</span>
              </CardTitle>
              <CardDescription>{t("platform.createPlanDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSubmit} className="space-y-3">
                {createError ? (
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                    <AlertDescription>{createError}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="space-y-1">
                  <Label htmlFor="new-plan-code">{t("platform.planCodeLabel")}</Label>
                  <Input
                    id="new-plan-code"
                    required
                    className="font-mono"
                    placeholder={t("platform.planCodePlaceholder")}
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-plan-name">{t("platform.colPlanName")}</Label>
                  <Input
                    id="new-plan-name"
                    required
                    placeholder={t("platform.planNamePlaceholder")}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-plan-price">{t("platform.colMonthlyPrice")}</Label>
                  <Input
                    id="new-plan-price"
                    required
                    className="font-mono"
                    value={monthlyPrice}
                    onChange={(event) => setMonthlyPrice(event.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-plan-annual-price">{t("platform.annualPriceLabel")}</Label>
                  <Input
                    id="new-plan-annual-price"
                    className="font-mono"
                    placeholder={t("platform.annualPricePlaceholder")}
                    value={annualPrice}
                    onChange={(event) => setAnnualPrice(event.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="new-plan-branches">{t("platform.maxBranchesLabel")}</Label>
                    <Input
                      id="new-plan-branches"
                      type="number"
                      min={1}
                      required
                      value={maxBranches}
                      onChange={(event) => setMaxBranches(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="new-plan-users">{t("platform.maxUsersLabel")}</Label>
                    <Input
                      id="new-plan-users"
                      type="number"
                      min={1}
                      required
                      value={maxUsers}
                      onChange={(event) => setMaxUsers(event.target.value)}
                    />
                  </div>
                </div>
                <Button type="submit" size="sm" disabled={createPlanMutation.isPending}>
                  {createPlanMutation.isPending
                    ? t("actions.saving")
                    : t("platform.createPlanButton")}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
