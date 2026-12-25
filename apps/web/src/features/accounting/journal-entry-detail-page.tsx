"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

interface JournalEntryDetailPageProps {
  readonly entryId: string;
}

export function JournalEntryDetailPage({ entryId }: JournalEntryDetailPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("accounting.read");
  const canWrite = hasPermission("accounting.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const backHref = resolveSafeReturnTo(
    searchParams.get("returnTo"),
    "/admin/accounting?tab=journals",
  );
  const currentHref = appendReturnTo(
    `/admin/accounting/journals/${entryId}`,
    searchParams.get("returnTo"),
  );

  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const entryQuery = useQuery({
    queryKey: ["accounting-journal-detail", entryId],
    enabled: canRead && Boolean(entryId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/accounting/journal-entries/{id}", {
        params: { path: { id: entryId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("accounting.journals.loadDetailError")));
      }
      return data;
    },
  });

  const reverseMutation = useMutation({
    mutationFn: async () => {
      const reason = reverseReason.trim();
      if (reason.length < 3) {
        throw new Error(t("errors.reasonMinLength"));
      }
      const { data, error } = await apiClient.POST(
        "/api/v1/accounting/journal-entries/{id}/reverse",
        {
          params: {
            path: { id: entryId },
            header: {
              "Idempotency-Key": idempotency.getKey("reverse-je", { entryId, reason }),
            },
          },
          body: { reason },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("accounting.journals.reverseError")));
      }
      return data;
    },
    onSuccess: (reversing) => {
      idempotency.clear("reverse-je");
      setReverseOpen(false);
      setReverseReason("");
      setReverseError(null);
      pushToast({
        title: t("accounting.journals.reversedToast", { entryNumber: reversing.entryNumber }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["accounting-journal-detail", entryId] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-journals"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-trial-balance"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-balance-sheet"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-cash-flow"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-accounts"] });
      router.push(appendReturnTo(`/admin/accounting/journals/${reversing.id}`, backHref));
    },
    onError: (err) => {
      setReverseError(err instanceof Error ? err.message : t("accounting.journals.reverseError"));
    },
  });

  function handleReverseSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setReverseError(null);
    reverseMutation.mutate();
  }

  const baseBreadcrumbs = [
    { label: t("pages.accounting.title"), href: "/admin/accounting" },
    { label: t("accounting.tabs.journals"), href: backHref },
  ];

  if (!canRead) {
    return (
      <div className="space-y-3" data-testid="journal-entry-detail-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("accounting.journals.detailTitle") }]}
          title={t("accounting.journals.detailTitle")}
        />
        <PermissionDeniedAlert permission="accounting.read" />
      </div>
    );
  }

  if (entryQuery.isLoading) {
    return (
      <div className="space-y-3" data-testid="journal-entry-detail-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.loadingRecord") }]}
          title={t("detailNav.loadingRecord")}
        />
        <TableSkeleton rows={5} columns={4} label={t("actions.loading")} />
      </div>
    );
  }

  if (entryQuery.isError || !entryQuery.data) {
    return (
      <div className="space-y-3" data-testid="journal-entry-detail-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("accounting.journals.detailTitle") }]}
          title={t("accounting.journals.detailTitle")}
        />
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={
            entryQuery.error instanceof Error
              ? entryQuery.error.message
              : t("detailNav.notFoundDescription")
          }
          secondaryAction={
            <Button asChild size="sm" variant="outline">
              <Link href={backHref}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const entry = entryQuery.data;
  const canReverse = canWrite && entry.status === "POSTED" && !entry.reversedEntryId;

  return (
    <div className="space-y-2.5" data-testid="journal-entry-detail-page">
      <PageHeader
        compact
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[...baseBreadcrumbs, { label: entry.entryNumber }]}
        title={entry.entryNumber}
        subtitle={formatDisplayDateTime(entry.entryDate, locale)}
        badge={
          <>
            <StatusBadge status={entry.status} size="md" />
            <StatusBadge status={entry.sourceType} tone="neutral" icon={false} size="sm" />
          </>
        }
        actions={
          canReverse ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="reverse-journal-button"
              onClick={() => {
                setReverseError(null);
                setReverseReason("");
                setReverseOpen(true);
              }}
              className="gap-1.5"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{t("accounting.journals.reverseButton")}</span>
            </Button>
          ) : null
        }
      />

      {entry.reversedByEntryId ? (
        <Alert>
          <AlertTitle>
            {t("accounting.journals.reversedByNotice", { entryNumber: entry.entryNumber })}
          </AlertTitle>
          <AlertDescription className="pt-1">
            <Button asChild size="sm" variant="outline">
              <Link
                href={appendReturnTo(
                  `/admin/accounting/journals/${entry.reversedByEntryId}`,
                  backHref,
                )}
              >
                {t("accounting.journals.viewLinkedEntry")}
              </Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {entry.reversedEntryId ? (
        <Alert>
          <AlertTitle>{t("accounting.journals.reversesNotice")}</AlertTitle>
          <AlertDescription className="pt-1">
            <Button asChild size="sm" variant="outline">
              <Link
                href={appendReturnTo(
                  `/admin/accounting/journals/${entry.reversedEntryId}`,
                  backHref,
                )}
              >
                {t("accounting.journals.viewLinkedEntry")}
              </Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <DetailSummaryGrid className="lg:grid-cols-4">
        <DetailField
          label={t("accounting.journals.colEntryNumber")}
          value={entry.entryNumber}
          mono
        />
        <DetailField
          label={t("table.branch")}
          value={entry.branchCode ? `${entry.branchCode} — ${entry.branchName ?? ""}` : "—"}
        />
        <DetailField label={t("table.reference")} value={entry.referenceNo ?? "—"} mono />
        <DetailField
          label={t("table.total")}
          value={formatMoneyDisplay(entry.totalDebit, currencyScale, currency)}
        />
        <DetailField label={t("accounting.journals.colMemo")} value={entry.memo} fullWidth />
      </DetailSummaryGrid>

      <Card variant="worklist">
        <CardHeader className="border-b border-[var(--border-subtle)]">
          <CardTitle id="journal-lines-heading">
            {t("accounting.journals.linesHeading", { count: entry.lines.length })}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveTableWrapper headingId="journal-lines-heading" mode="scroll" flush>
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>{t("accounting.accounts.colAccount")}</th>
                  <th>{t("table.type")}</th>
                  <th>{t("table.description")}</th>
                  <th className="text-end">{t("accounting.journals.colDebit")}</th>
                  <th className="text-end">{t("accounting.journals.colCredit")}</th>
                </tr>
              </thead>
              <tbody>
                {entry.lines.map((line) => {
                  const bilingual = formatBilingualName(
                    line.accountName,
                    line.accountNameSecondary,
                  );
                  const ledgerHref = appendReturnTo(
                    `/admin/accounting/accounts/${line.accountId}`,
                    currentHref,
                  );
                  return (
                    <tr key={line.id}>
                      <td data-label={t("accounting.accounts.colAccount")}>
                        <Link
                          href={ledgerHref}
                          className="font-medium text-[var(--accent-interactive)] hover:underline"
                        >
                          <span className="font-mono">{line.accountCode}</span> —{" "}
                          {bilingual.primary}
                        </Link>
                      </td>
                      <td data-label={t("table.type")}>
                        <StatusBadge
                          status={line.accountType}
                          tone="neutral"
                          icon={false}
                          size="sm"
                        />
                      </td>
                      <td data-label={t("table.description")}>{line.description ?? "—"}</td>
                      <td
                        data-label={t("accounting.journals.colDebit")}
                        className="erp-type-table-cell text-end tabular-nums whitespace-nowrap"
                      >
                        {formatMoneyDisplay(line.debit, currencyScale, currency)}
                      </td>
                      <td
                        data-label={t("accounting.journals.colCredit")}
                        className="erp-type-table-cell text-end tabular-nums whitespace-nowrap"
                      >
                        {formatMoneyDisplay(line.credit, currencyScale, currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[var(--border-strong)] font-semibold">
                  <td colSpan={3}>{t("table.total")}</td>
                  <td className="text-end tabular-nums whitespace-nowrap">
                    {formatMoneyDisplay(entry.totalDebit, currencyScale, currency)}
                  </td>
                  <td className="text-end tabular-nums whitespace-nowrap">
                    {formatMoneyDisplay(entry.totalCredit, currencyScale, currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>

      <ModalDialog
        open={reverseOpen}
        onClose={() => {
          if (!reverseMutation.isPending) {
            setReverseOpen(false);
          }
        }}
        title={t("accounting.journals.reverseTitle")}
        description={t("accounting.journals.reverseDesc", { entryNumber: entry.entryNumber })}
        testId="reverse-journal-modal"
      >
        <form onSubmit={handleReverseSubmit} className="space-y-3">
          {reverseError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
              <AlertDescription>{reverseError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1">
            <Label htmlFor="reverse-je-reason">{t("accounting.journals.reverseReasonLabel")}</Label>
            <Input
              id="reverse-je-reason"
              minLength={3}
              maxLength={500}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={reverseMutation.isPending}
              onClick={() => setReverseOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm" variant="destructive" disabled={reverseMutation.isPending}>
              {reverseMutation.isPending
                ? t("actions.saving")
                : t("accounting.journals.reverseConfirmButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
