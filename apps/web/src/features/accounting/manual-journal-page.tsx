"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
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
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { queryKeys } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

interface DraftLine {
  readonly key: string;
  readonly accountId: string;
  readonly debit: string;
  readonly credit: string;
  readonly description: string;
}

function makeEmptyLine(index: number): DraftLine {
  return {
    key: `line-${index}-${Date.now()}`,
    accountId: "",
    debit: "",
    credit: "",
    description: "",
  };
}

export function ManualJournalPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canWrite = hasPermission("accounting.write");
  const canReadBranches = hasPermission("branches.read");
  const backHref = resolveSafeReturnTo(
    searchParams.get("returnTo"),
    "/admin/accounting?tab=journals",
  );

  const [branchId, setBranchId] = useState("");
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [referenceNo, setReferenceNo] = useState("");
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<readonly DraftLine[]>(() => [
    makeEmptyLine(1),
    makeEmptyLine(2),
  ]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const accountsQuery = useQuery({
    queryKey: ["accounting-accounts-active"],
    enabled: canWrite,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/accounting/accounts", {
        params: { query: { isActive: true } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("accounting.accounts.loadError")));
      }
      return data.data;
    },
  });

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
    enabled: canWrite && canReadBranches,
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

  const postMutation = useMutation({
    mutationFn: async () => {
      const payloadLines = lines.map((line) => ({
        accountId: line.accountId,
        ...(line.debit.trim() ? { debit: line.debit.trim() } : {}),
        ...(line.credit.trim() ? { credit: line.credit.trim() } : {}),
        ...(line.description.trim() ? { description: line.description.trim() } : {}),
      }));
      const body = {
        branchId: branchId || null,
        entryDate,
        referenceNo: referenceNo.trim() || null,
        memo: memo.trim(),
        lines: payloadLines,
      };
      const { data, error } = await apiClient.POST("/api/v1/accounting/journal-entries", {
        params: {
          header: {
            "Idempotency-Key": idempotency.getKey("manual-je", body),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("accounting.journals.createError")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("manual-je");
      setErrorMsg(null);
      pushToast({
        title: t("accounting.journals.createdToast", { entryNumber: created.entryNumber }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["accounting-journals"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-trial-balance"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-balance-sheet"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-cash-flow"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-accounts"] });
      router.push(appendReturnTo(`/admin/accounting/journals/${created.id}`, backHref));
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : t("accounting.journals.createError"));
    },
  });

  function updateLine(key: string, patch: Partial<DraftLine>): void {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMsg(null);
    postMutation.mutate();
  }

  const baseBreadcrumbs = [
    { label: t("pages.accounting.title"), href: "/admin/accounting" },
    { label: t("accounting.tabs.journals"), href: backHref },
  ];

  if (!canWrite) {
    return (
      <div className="space-y-3" data-testid="manual-journal-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("accounting.journals.createTitle") }]}
          title={t("accounting.journals.createTitle")}
        />
        <PermissionDeniedAlert permission="accounting.write" />
      </div>
    );
  }

  const accounts = accountsQuery.data ?? [];
  const branches = branchesQuery.data ?? [];

  return (
    <div className="space-y-3.5" data-testid="manual-journal-page">
      <PageHeader
        compact
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[...baseBreadcrumbs, { label: t("accounting.journals.createTitle") }]}
        title={t("accounting.journals.createTitle")}
        subtitle={t("accounting.journals.createSubtitle")}
      />

      {errorMsg ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      ) : null}

      <Card variant="surface">
        <CardHeader className="border-b border-[var(--border-subtle)]">
          <CardTitle>{t("accounting.journals.createTitle")}</CardTitle>
          <CardDescription>{t("accounting.journals.createSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          {accountsQuery.isLoading ? (
            <TableSkeleton rows={4} columns={4} label={t("actions.loading")} />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="je-entry-date">{t("accounting.journals.entryDateLabel")}</Label>
                  <Input
                    id="je-entry-date"
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="je-branch">{t("table.branch")}</Label>
                  <Select
                    id="je-branch"
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                  >
                    <option value="">{t("accounting.journals.tenantWideBranchOption")}</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.code} — {branch.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="je-ref">{t("table.reference")}</Label>
                  <Input
                    id="je-ref"
                    value={referenceNo}
                    placeholder={t("accounting.journals.referencePlaceholder")}
                    onChange={(e) => setReferenceNo(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="je-memo">{t("accounting.journals.colMemo")}</Label>
                <Input
                  id="je-memo"
                  minLength={2}
                  maxLength={500}
                  value={memo}
                  placeholder={t("accounting.journals.memoPlaceholder")}
                  onChange={(e) => setMemo(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="erp-type-body-strong text-[var(--text-primary)]">
                    {t("accounting.journals.linesHeading", { count: lines.length })}
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setLines((prev) => [...prev, makeEmptyLine(prev.length + 1)])}
                    className="gap-1.5"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>{t("accounting.journals.addLineButton")}</span>
                  </Button>
                </div>

                <div className="space-y-2">
                  {lines.map((line, index) => (
                    <div
                      key={line.key}
                      className="erp-surface-subtle grid gap-2 rounded-[var(--radius-sm)] p-2.5 sm:grid-cols-12 sm:items-end"
                    >
                      <div className="space-y-1 sm:col-span-4">
                        <Label htmlFor={`je-acc-${index}`}>
                          {t("accounting.accounts.colAccount")}
                        </Label>
                        <Select
                          id={`je-acc-${index}`}
                          value={line.accountId}
                          onChange={(e) => updateLine(line.key, { accountId: e.target.value })}
                          required
                        >
                          <option value="">
                            {t("accounting.journals.selectAccountPlaceholder")}
                          </option>
                          {accounts.map((acc) => {
                            const bilingual = formatBilingualName(acc.name, acc.nameSecondary);
                            return (
                              <option key={acc.id} value={acc.id}>
                                {acc.code} — {bilingual.primary}
                              </option>
                            );
                          })}
                        </Select>
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor={`je-dr-${index}`}>
                          {t("accounting.journals.colDebit")}
                        </Label>
                        <Input
                          id={`je-dr-${index}`}
                          inputMode="decimal"
                          placeholder="0.00"
                          value={line.debit}
                          onChange={(e) =>
                            updateLine(line.key, {
                              debit: e.target.value,
                              ...(e.target.value.trim() ? { credit: "" } : {}),
                            })
                          }
                          className="tabular-nums"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor={`je-cr-${index}`}>
                          {t("accounting.journals.colCredit")}
                        </Label>
                        <Input
                          id={`je-cr-${index}`}
                          inputMode="decimal"
                          placeholder="0.00"
                          value={line.credit}
                          onChange={(e) =>
                            updateLine(line.key, {
                              credit: e.target.value,
                              ...(e.target.value.trim() ? { debit: "" } : {}),
                            })
                          }
                          className="tabular-nums"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-3">
                        <Label htmlFor={`je-desc-${index}`}>{t("table.description")}</Label>
                        <Input
                          id={`je-desc-${index}`}
                          value={line.description}
                          onChange={(e) => updateLine(line.key, { description: e.target.value })}
                        />
                      </div>

                      <div className="flex justify-end sm:col-span-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={lines.length <= 2}
                          aria-label={t("actions.removeLine", { index: index + 1 })}
                          onClick={() =>
                            setLines((prev) => prev.filter((entry) => entry.key !== line.key))
                          }
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Button asChild type="button" variant="outline" size="sm">
                  <Link href={backHref}>{t("common.cancel")}</Link>
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  data-testid="post-manual-journal-submit"
                  disabled={postMutation.isPending}
                >
                  {postMutation.isPending
                    ? t("accounting.journals.postingButton")
                    : t("accounting.journals.postButton")}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
