"use client";

import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardEdit, Clock, XCircle } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  EmptyState,
  MetricStrip,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { parseSimpleCashInput, sumNonCashPaymentsTotal } from "@/features/cash/cash-helpers";
import { CashSessionCloseDialog } from "@/features/cash/cash-session-close-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

function CashSessionDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={4} label={t("detailNav.loadingRecord")} />;
}

export default function CashSessionDetailPage() {
  return (
    <Suspense fallback={<CashSessionDetailFallback />}>
      <CashSessionDetailContent />
    </Suspense>
  );
}

function CashSessionDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session: authSession, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { getMethodLabel } = useTenantPaymentMethods();
  const { pushToast } = useToast();

  const rawId = params?.id;
  const sessionId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/cash?tab=sessions");

  const canOperate = hasPermission("cash.session.operate");
  const canViewAll = hasPermission("cash.session.view_all");
  const canReview = hasPermission("cash.session.review");
  const canDailyClosingRead =
    hasPermission("cash.closing.confirm") ||
    hasPermission("cash.closing.reopen") ||
    hasPermission("reports.read");
  const hasSessionAccess = canOperate || canViewAll || canReview || canDailyClosingRead;

  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;

  const [reviewNotes, setReviewNotes] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [convertHandoverModalOpen, setConvertHandoverModalOpen] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [correctedActualCashInput, setCorrectedActualCashInput] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");

  function invalidateCashQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
    void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
    void queryClient.invalidateQueries({ queryKey: ["daily-closings"] });
    void queryClient.invalidateQueries({ queryKey: ["owner-dashboard"] });
  }

  const summaryQuery = useQuery({
    queryKey: ["cashier-session-summary", sessionId],
    enabled: hasSessionAccess && Boolean(sessionId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/{id}/summary", {
        params: { path: { id: sessionId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.loadSessionSummaryError")));
      }
      return data;
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async (decision: "APPROVED" | "REJECTED") => {
      if (!sessionId) {
        throw new Error(t("cash.detailDrawer.noSessionSelectedError"));
      }
      if (decision === "REJECTED" && reviewNotes.trim().length < 3) {
        throw new Error(t("cash.rejectReasonRequiredHint"));
      }
      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/{id}/review", {
        params: { path: { id: sessionId } },
        body: {
          decision,
          ...(reviewNotes.trim() ? { notes: reviewNotes.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.detailDrawer.submitReviewError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setReviewNotes("");
      setActionError(null);
      pushToast({
        title: t(
          updated.status === "REJECTED"
            ? "cash.detailDrawer.toastRejectedSession"
            : "cash.detailDrawer.toastReviewedSession",
          { sessionNumber: updated.sessionNumber },
        ),
        variant: updated.status === "REJECTED" ? "info" : "success",
      });
      void summaryQuery.refetch();
      invalidateCashQueries();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : t("cash.detailDrawer.submitReviewError"));
    },
  });

  const parsedCorrectionCash = parseSimpleCashInput(
    correctedActualCashInput,
    currencyScale,
    t("cash.actualCashLabel"),
  );

  const correctionMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) {
        throw new Error(t("cash.detailDrawer.noSessionSelectedError"));
      }
      if (!parsedCorrectionCash.valid || parsedCorrectionCash.normalized === null) {
        throw new Error(
          parsedCorrectionCash.error ?? t("cash.detailDrawer.enterCorrectedCashError"),
        );
      }
      if (correctionReason.trim().length < 3) {
        throw new Error(t("cash.detailDrawer.correctionReasonError"));
      }
      const { data, error } = await apiClient.POST(
        "/api/v1/cashier-sessions/{id}/closing-corrections",
        {
          params: { path: { id: sessionId } },
          body: {
            actualClosingCash: parsedCorrectionCash.normalized,
            reason: correctionReason.trim(),
          },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, t("cash.detailDrawer.recordCorrectionError")),
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      setCorrectionModalOpen(false);
      setCorrectionError(null);
      setCorrectedActualCashInput("");
      setCorrectionReason("");
      setActionError(null);
      pushToast({
        title: t("cash.detailDrawer.toastCorrectionRecorded", {
          sessionNumber: updated.sessionNumber,
        }),
        variant: "info",
      });
      void summaryQuery.refetch();
      invalidateCashQueries();
    },
    onError: (err) => {
      setCorrectionError(
        err instanceof Error ? err.message : t("cash.detailDrawer.applyCorrectionError"),
      );
    },
  });

  const convertHandoverMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) {
        throw new Error(t("cash.detailDrawer.noSessionSelectedError"));
      }
      const { data, error } = await apiClient.POST(
        "/api/v1/cashier-sessions/{id}/convert-handover",
        {
          params: { path: { id: sessionId } },
          body: {},
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.convertHandoverError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setConvertHandoverModalOpen(false);
      setActionError(null);
      pushToast({
        title: t("cash.convertHandoverToast", { sessionNumber: updated.sessionNumber }),
        variant: "success",
      });
      void summaryQuery.refetch();
      invalidateCashQueries();
    },
    onError: (err) => {
      setConvertHandoverModalOpen(false);
      setActionError(err instanceof Error ? err.message : t("cash.convertHandoverError"));
    },
  });

  const summary = summaryQuery.data;
  const sessionRow = summary?.session;

  const breadcrumbs = [
    { label: t("pages.cash.title"), href: returnTo },
    { label: sessionRow ? sessionRow.sessionNumber : t("detailNav.sessionDetails") },
  ];

  if (!hasSessionAccess) {
    return (
      <div className="space-y-3" data-testid="cash-session-detail-page">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.sessionDetails")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.cash.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="cash.session.operate or cash.session.view_all" />
      </div>
    );
  }

  const activeMembership =
    authSession?.memberships?.find((m) => m.tenantId === authSession.tenant?.id) ?? null;
  const isOwnerAdmin = Boolean(activeMembership?.isOwner) && authSession?.sessionKind !== "POS_PIN";
  const isSelfOperated =
    Boolean(sessionRow) &&
    (sessionRow?.cashierUserId === authSession?.user.id ||
      sessionRow?.closedById === authSession?.user.id);
  const isBlockedBySelfReview = isSelfOperated && !isOwnerAdmin;
  const canPerformReviewDecision =
    Boolean(sessionRow) && canReview && sessionRow?.status === "CLOSED";
  const canApplyCorrection = Boolean(sessionRow) && canReview && sessionRow?.status !== "OPEN";
  const canCloseOpenSession =
    Boolean(sessionRow) &&
    sessionRow?.status === "OPEN" &&
    canOperate &&
    (sessionRow?.cashierUserId === authSession?.user.id || canReview);
  const canConvertHandover = Boolean(summary?.canConvertHandoverToEndOfDay);

  const nonCashTotal = summary
    ? sumNonCashPaymentsTotal(summary.paymentsByMethod, currencyScale)
    : "0";
  const cashVariance = sessionRow?.cashVariance ?? null;

  function handleCorrectionSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setCorrectionError(null);
    correctionMutation.mutate();
  }

  return (
    <div className="space-y-3" data-testid="cash-session-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={
          sessionRow
            ? `${sessionRow.sessionNumber} — ${sessionRow.cashierName}`
            : t("detailNav.sessionDetails")
        }
        subtitle={
          sessionRow
            ? `${sessionRow.branchCode} (${sessionRow.cashDrawerName}) · ${sessionRow.businessDate}`
            : undefined
        }
        badge={sessionRow ? <StatusBadge status={sessionRow.status} size="md" /> : undefined}
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.cash.title") })}
        breadcrumbs={breadcrumbs}
        actions={
          canCloseOpenSession || canConvertHandover ? (
            <div className="flex flex-wrap items-center gap-2">
              {canConvertHandover ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="session-convert-handover-trigger"
                  onClick={() => setConvertHandoverModalOpen(true)}
                  className="min-h-[max(1.75rem,var(--target-size))]"
                >
                  {t("cash.convertHandoverButton")}
                </Button>
              ) : null}
              {canCloseOpenSession ? (
                <Button
                  type="button"
                  size="sm"
                  data-testid="session-detail-close-trigger"
                  onClick={() => setCloseModalOpen(true)}
                  className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                >
                  <Clock className="size-3.5" aria-hidden="true" />
                  <span>{t("cash.closeHandoverButton")}</span>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {summaryQuery.isLoading ? (
        <TableSkeleton rows={6} columns={4} label={t("detailNav.loadingRecord")} />
      ) : summaryQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("cash.detailDrawer.errorLoadingTitle")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{summaryQuery.error.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !summary || !sessionRow ? (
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
        <div className="erp-type-body space-y-4">
          {actionError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.detailDrawer.reviewErrorTitle")}</AlertTitle>
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          ) : null}

          <MetricStrip
            ariaLabel={t("detailNav.sessionDetails")}
            items={[
              {
                id: "session-opening-float",
                label: t("table.openingFloat"),
                value: formatMoneyDisplay(sessionRow.openingFloat, currencyScale, currency),
              },
              {
                id: "session-expected-cash",
                label: t("cash.expectedCashLabel"),
                value:
                  summary.blindCountActive && sessionRow.expectedClosingCash === null
                    ? t("cash.blindCountHiddenValue")
                    : (sessionRow.expectedClosingCash ?? summary.expectedCash) !== null
                      ? formatMoneyDisplay(
                          (sessionRow.expectedClosingCash ?? summary.expectedCash)!,
                          currencyScale,
                          currency,
                        )
                      : "—",
                tone: "accent",
              },
              {
                id: "session-actual-cash",
                label: t("cash.actualCashLabel"),
                value:
                  sessionRow.actualClosingCash != null
                    ? formatMoneyDisplay(sessionRow.actualClosingCash, currencyScale, currency)
                    : t("cash.detailDrawer.pendingCloseLabel"),
              },
              {
                id: "session-variance",
                label: t("cash.varianceLabel"),
                value:
                  cashVariance !== null
                    ? formatMoneyDisplay(cashVariance, currencyScale, currency)
                    : t("cash.detailDrawer.pendingCloseLabel"),
                tone:
                  cashVariance === null
                    ? "neutral"
                    : compareDecimal(cashVariance, "0") === 0
                      ? "success"
                      : compareDecimal(cashVariance, "0") < 0
                        ? "danger"
                        : "warning",
              },
            ]}
          />

          {sessionRow.actualClosingCash != null ||
          sessionRow.varianceReason ||
          sessionRow.openingNote ||
          sessionRow.closingNote ||
          sessionRow.designatedNextFloat ||
          sessionRow.floatOverrideReason ||
          sessionRow.handoverDifference != null ||
          sessionRow.reviewNotes ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>{t("detailNav.overview")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {sessionRow.openingNote ? (
                  <p>
                    <span className="font-semibold">{t("cash.openingNoteLabel")}: </span>
                    <span>{sessionRow.openingNote}</span>
                  </p>
                ) : null}
                {sessionRow.floatOverrideReason ? (
                  <p>
                    <span className="font-semibold">{t("cash.floatOverrideReasonLabel")}: </span>
                    <span>{sessionRow.floatOverrideReason}</span>
                  </p>
                ) : null}
                {sessionRow.actualClosingCash != null ? (
                  <p>
                    <span className="font-semibold">{t("cash.actualCashLabel")}: </span>
                    <span className="tabular-nums">
                      {formatMoneyDisplay(sessionRow.actualClosingCash, currencyScale, currency)}
                    </span>
                    {sessionRow.closeReason ? ` (${localizeStatus(sessionRow.closeReason)})` : ""}
                  </p>
                ) : null}
                {sessionRow.designatedNextFloat != null ? (
                  <p>
                    <span className="font-semibold">{t("cash.designatedNextFloatLabel")}: </span>
                    <span className="tabular-nums">
                      {formatMoneyDisplay(sessionRow.designatedNextFloat, currencyScale, currency)}
                    </span>
                  </p>
                ) : null}
                {sessionRow.varianceReason ? (
                  <p>
                    <span className="font-semibold">{t("cash.varianceReasonLabel")}: </span>
                    <span>{sessionRow.varianceReason}</span>
                  </p>
                ) : null}
                {sessionRow.closingNote ? (
                  <p>
                    <span className="font-semibold">{t("cash.closingNoteLabel")}: </span>
                    <span>{sessionRow.closingNote}</span>
                  </p>
                ) : null}
                {sessionRow.handoverDifference != null ? (
                  <p>
                    <span className="font-semibold">
                      {t("cash.detailDrawer.handoverDiffLabel")}{" "}
                    </span>
                    {sessionRow.handoverExpectedAmount != null ? (
                      <span className="tabular-nums">
                        {t("table.expected")}{" "}
                        {formatMoneyDisplay(
                          sessionRow.handoverExpectedAmount,
                          currencyScale,
                          currency,
                        )}{" "}
                        · {t("cash.detailDrawer.diffShortLabel")}{" "}
                      </span>
                    ) : null}
                    <span className="tabular-nums">
                      {formatMoneyDisplay(sessionRow.handoverDifference, currencyScale, currency)}
                    </span>
                    {sessionRow.handoverNote ? ` — ${sessionRow.handoverNote}` : ""}
                  </p>
                ) : null}
                {sessionRow.reviewDecision || sessionRow.reviewNotes ? (
                  <p>
                    <span className="font-semibold">
                      {t("cash.detailDrawer.reviewPrefix")}
                      {sessionRow.reviewDecision
                        ? ` (${localizeStatus(sessionRow.reviewDecision)})`
                        : ""}
                      :{" "}
                    </span>
                    {sessionRow.reviewedByName ? <span>{sessionRow.reviewedByName} · </span> : null}
                    <span>{sessionRow.reviewNotes ?? "—"}</span>
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Cash Movements */}
            <Card className="lg:col-span-7">
              <CardHeader className="pb-2">
                <CardTitle>
                  {t("cash.movementsTitle")} ({summary.movements.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {summary.movements.length === 0 ? (
                  <p className="erp-surface-subtle rounded-[var(--radius-md)] p-3 text-[var(--text-muted)]">
                    {t("cash.detailDrawer.noMovementsRecorded")}
                  </p>
                ) : (
                  <div className="erp-surface-subtle divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                    {summary.movements.map((mov) => (
                      <div
                        key={mov.id}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={mov.movementType} />
                            <span className="erp-type-caption">
                              {formatDisplayDateTime(mov.occurredAt, locale)}
                            </span>
                          </div>
                          <p className="erp-type-helper-text mt-0.5 break-words text-[var(--text-secondary)]">
                            {mov.reason ?? localizeStatus(mov.sourceType)}
                          </p>
                        </div>
                        <span
                          className={`erp-type-body-strong shrink-0 tabular-nums ${
                            mov.direction === "IN"
                              ? "text-[var(--status-success-fg)]"
                              : "text-[var(--status-danger-fg)]"
                          }`}
                        >
                          {mov.direction === "IN" ? "+" : "-"}
                          {formatMoneyDisplay(mov.amount, currencyScale, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Non-Cash & Digital Methods Breakdown */}
            <Card className="lg:col-span-5">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{t("cash.nonCashBreakdownTitle")}</CardTitle>
                  <span className="erp-type-label font-semibold text-[var(--accent-interactive)] tabular-nums">
                    {t("cash.nonCashTotalLabel")}:{" "}
                    {formatMoneyDisplay(nonCashTotal, currencyScale, currency)}
                  </span>
                </div>
                <CardDescription>{t("cash.nonCashNote")}</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.paymentsByMethod.length === 0 ? (
                  <p className="erp-surface-subtle rounded-[var(--radius-md)] p-3 text-[var(--text-muted)]">
                    {t("cash.detailDrawer.noPaymentsRecorded")}
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {summary.paymentsByMethod.map((pm) => (
                      <div
                        key={pm.paymentMethod}
                        className="erp-surface-subtle rounded-[var(--radius-md)] px-3 py-2"
                      >
                        <p className="erp-type-label text-[var(--text-secondary)]">
                          {getMethodLabel(pm.paymentMethod)} ({pm.count})
                        </p>
                        <p className="erp-type-financial-amount">
                          {formatMoneyDisplay(pm.totalAmount, currencyScale, currency)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Count Audit History */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>
                {t("cash.countsHistoryTitle")} ({summary.counts.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {summary.counts.length === 0 ? (
                <p className="erp-type-helper-text text-[var(--text-muted)]">
                  {t("emptyStates.noRecords")}
                </p>
              ) : (
                summary.counts.map((cnt) => (
                  <details
                    key={cnt.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium">
                      <span>
                        {localizeStatus(cnt.countType)} ·{" "}
                        {formatDisplayDateTime(cnt.countedAt, locale)}
                      </span>
                      <span className="erp-type-body-strong tabular-nums">
                        {formatMoneyDisplay(cnt.totalAmount, currencyScale, currency)}
                      </span>
                    </summary>
                    {cnt.notes ? (
                      <p className="erp-type-helper-text mt-1 text-[var(--text-secondary)]">
                        {cnt.notes}
                      </p>
                    ) : null}
                    {cnt.lines.some((l) => l.quantity > 0) ? (
                      <div className="erp-type-caption mt-2 grid grid-cols-2 gap-1 border-t border-[var(--border-subtle)] pt-2 sm:grid-cols-3">
                        {cnt.lines
                          .filter((l) => l.quantity > 0)
                          .map((l) => (
                            <span key={l.id} className="tabular-nums">
                              {formatMoneyDisplay(l.denominationValue, currencyScale, currency)} ×{" "}
                              {l.quantity} ={" "}
                              {formatMoneyDisplay(l.lineTotal, currencyScale, currency)}
                            </span>
                          ))}
                      </div>
                    ) : null}
                  </details>
                ))
              )}
            </CardContent>
          </Card>

          {/* Manager Review & Closing Correction Controls */}
          {canApplyCorrection ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>{t("cash.detailDrawer.managerReconciliationHeading")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {canPerformReviewDecision && isBlockedBySelfReview ? (
                  <Alert>
                    <AlertTitle>{t("cash.managerApprovalTitle")}</AlertTitle>
                    <AlertDescription>{t("cash.selfReviewBlockedHint")}</AlertDescription>
                  </Alert>
                ) : null}

                {canPerformReviewDecision && !isBlockedBySelfReview ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="review-session-notes">{t("cash.reviewNotesLabel")}</Label>
                      <Input
                        id="review-session-notes"
                        data-testid="review-session-notes-input"
                        value={reviewNotes}
                        onChange={(event) => setReviewNotes(event.target.value)}
                        placeholder={t("cash.detailDrawer.reviewNotesPlaceholder")}
                        className="min-h-[max(2rem,var(--target-size))]"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="session-closing-correction-trigger"
                        onClick={() => {
                          setCorrectionError(null);
                          setCorrectionModalOpen(true);
                        }}
                        className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                      >
                        <ClipboardEdit className="size-3.5" aria-hidden="true" />
                        <span>{t("cash.correctionButton")}</span>
                      </Button>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid="session-review-reject-button"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate("REJECTED")}
                          className="min-h-[max(1.75rem,var(--target-size))] gap-1.5 text-[var(--status-danger-fg)]"
                        >
                          <XCircle className="size-3.5" aria-hidden="true" />
                          <span>{t("cash.reviewRejectButton")}</span>
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          data-testid="session-review-approve-button"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate("APPROVED")}
                          className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>
                            {reviewMutation.isPending
                              ? t("actions.saving")
                              : t("cash.reviewApproveButton")}
                          </span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-start">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="session-closing-correction-trigger"
                      onClick={() => {
                        setCorrectionError(null);
                        setCorrectionModalOpen(true);
                      }}
                      className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                    >
                      <ClipboardEdit className="size-3.5" aria-hidden="true" />
                      <span>{t("cash.correctionButton")}</span>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          {canCloseOpenSession ? (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                <div className="space-y-0.5">
                  <h3 className="erp-type-subsection-title">{t("cash.closeHandoverButton")}</h3>
                  <p className="erp-type-helper-text text-[var(--text-secondary)]">
                    {sessionRow.cashierUserId === authSession?.user.id
                      ? t("cash.detailDrawer.closeSelfHint")
                      : t("cash.detailDrawer.closeOtherHint", {
                          cashierName: sessionRow.cashierName,
                        })}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setCloseModalOpen(true)}
                  className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                >
                  <Clock className="size-3.5" aria-hidden="true" />
                  <span>{t("cash.closeHandoverButton")}</span>
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      <CashSessionCloseDialog
        open={closeModalOpen}
        sessionId={sessionRow?.id ?? null}
        onClose={() => setCloseModalOpen(false)}
        onClosed={(closed) => {
          setCloseModalOpen(false);
          pushToast({
            title: t("cash.closedSessionToast", { sessionNumber: closed.sessionNumber }),
            variant: "success",
          });
          void summaryQuery.refetch();
          invalidateCashQueries();
        }}
      />

      <ModalDialog
        open={correctionModalOpen}
        onClose={() => {
          if (!correctionMutation.isPending) {
            setCorrectionModalOpen(false);
          }
        }}
        closeOnBackdropClick={!correctionMutation.isPending}
        maxWidthClassName="max-w-xl"
        title={t("cash.correctionButton")}
        description={t("cash.detailDrawer.correctionModalDesc")}
        testId="cash-closing-correction-modal"
      >
        <form onSubmit={handleCorrectionSubmit} className="space-y-4">
          {correctionError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.detailDrawer.correctionFailedTitle")}</AlertTitle>
              <AlertDescription>{correctionError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="correction-actual-cash">
              {t("cash.actualCashLabel")} ({currency}) *
            </Label>
            <Input
              id="correction-actual-cash"
              data-testid="correction-actual-cash-input"
              inputMode="decimal"
              value={correctedActualCashInput}
              onChange={(event) => setCorrectedActualCashInput(event.target.value)}
              placeholder={
                currencyScale === 0
                  ? t("cash.detailDrawer.correctionCashPlaceholderInt")
                  : t("cash.closeDialog.actualCashPlaceholderDec")
              }
              className="erp-type-financial-amount h-11"
              required
            />
            {correctedActualCashInput.trim() &&
            !parsedCorrectionCash.valid &&
            parsedCorrectionCash.error ? (
              <p className="erp-type-helper-text text-[var(--status-danger-fg)]">
                {parsedCorrectionCash.error}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="correction-reason">{t("cash.correctionReasonLabel")}</Label>
            <Input
              id="correction-reason"
              data-testid="correction-reason-input"
              value={correctionReason}
              minLength={3}
              maxLength={500}
              onChange={(event) => setCorrectionReason(event.target.value)}
              placeholder={t("cash.detailDrawer.correctionReasonPlaceholder")}
              className="min-h-[max(2rem,var(--target-size))]"
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={correctionMutation.isPending}
              onClick={() => setCorrectionModalOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              data-testid="correction-submit-button"
              disabled={correctionMutation.isPending || !parsedCorrectionCash.valid}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {correctionMutation.isPending ? t("actions.saving") : t("cash.correctionButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={convertHandoverModalOpen}
        onClose={() => {
          if (!convertHandoverMutation.isPending) {
            setConvertHandoverModalOpen(false);
          }
        }}
        title={t("cash.convertHandoverTitle")}
        description={t("cash.convertHandoverDesc")}
        testId="convert-handover-modal"
        maxWidthClassName="max-w-md"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={convertHandoverMutation.isPending}
            onClick={() => setConvertHandoverModalOpen(false)}
            className="min-h-[max(2rem,var(--target-size))]"
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            data-testid="confirm-convert-handover-button"
            disabled={convertHandoverMutation.isPending}
            onClick={() => convertHandoverMutation.mutate()}
            className="min-h-[max(2rem,var(--target-size))]"
          >
            {convertHandoverMutation.isPending
              ? t("actions.saving")
              : t("cash.convertHandoverConfirmButton")}
          </Button>
        </div>
      </ModalDialog>
    </div>
  );
}
