"use client";

import type { components } from "@retail-erp/api-client";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  isInteractiveRowTarget,
  PageHeader,
  RowChevronCell,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type AuditLogEntryDto = components["schemas"]["AuditLogItemDto"];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTITY_PRESETS = ["", "EXPENSE", "SETTING", "INVOICE", "ROLE"] as const;

type DiffKind = "ADDED" | "REMOVED" | "CHANGED" | "UNCHANGED";

interface AuditFieldDiff {
  readonly field: string;
  readonly before: string;
  readonly after: string;
  readonly kind: DiffKind;
}

function formatDiffValue(val: unknown): string {
  if (val === undefined) return "—";
  if (val === null) return "null";
  if (typeof val === "string") return val;
  return JSON.stringify(val);
}

function buildAuditFieldDiffs(
  oldValues: Record<string, unknown> | null | undefined,
  newValues: Record<string, unknown> | null | undefined,
): readonly AuditFieldDiff[] {
  const keys = new Set<string>([...Object.keys(oldValues ?? {}), ...Object.keys(newValues ?? {})]);
  const diffs: AuditFieldDiff[] = [];
  for (const key of [...keys].sort()) {
    const hasOld = oldValues !== null && oldValues !== undefined && key in oldValues;
    const hasNew = newValues !== null && newValues !== undefined && key in newValues;
    const oldVal = hasOld ? oldValues[key] : undefined;
    const newVal = hasNew ? newValues[key] : undefined;
    const before = formatDiffValue(oldVal);
    const after = formatDiffValue(newVal);
    const kind: DiffKind = !hasOld
      ? "ADDED"
      : !hasNew
        ? "REMOVED"
        : before !== after
          ? "CHANGED"
          : "UNCHANGED";
    diffs.push({ field: key, before, after, kind });
  }
  return diffs.sort((a, b) => {
    const rank = (k: DiffKind) => (k === "UNCHANGED" ? 1 : 0);
    return rank(a.kind) - rank(b.kind);
  });
}

export default function AdminAuditLogsPage() {
  const { hasPermission } = useAuth();
  const { t, locale } = useI18n();
  const canReadAuditLogs = hasPermission("audit_logs.read");

  // Draft vs applied filters so partial UUIDs don't fail DTO validation mid-typing
  const [draftEntityType, setDraftEntityType] = useState("");
  const [draftAction, setDraftAction] = useState("");
  const [draftEntityId, setDraftEntityId] = useState("");
  const [filterError, setFilterError] = useState<string | null>(null);

  const [appliedFilters, setAppliedFilters] = useState<{
    readonly entityType: string;
    readonly action: string;
    readonly entityId: string;
  }>({ entityType: "", action: "", entityId: "" });

  const [page, setPage] = useState(1);
  const [inspectedEntry, setInspectedEntry] = useState<AuditLogEntryDto | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const auditQuery = useQuery({
    queryKey: ["audit-logs", { page, ...appliedFilters }],
    enabled: canReadAuditLogs,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/audit-logs", {
        params: {
          query: {
            page,
            limit: 25,
            sortOrder: "desc",
            entityType: appliedFilters.entityType || undefined,
            action: appliedFilters.action || undefined,
            entityId: appliedFilters.entityId || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("auditLogs.loadError")));
      }
      return data;
    },
  });

  function handleApplyFilters(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    const trimmedId = draftEntityId.trim();
    if (trimmedId && !UUID_REGEX.test(trimmedId)) {
      setFilterError(t("auditLogs.invalidEntityUuid"));
      return;
    }
    setFilterError(null);
    setPage(1);
    setAppliedFilters({
      entityType: draftEntityType.trim().toUpperCase(),
      action: draftAction.trim().toUpperCase(),
      entityId: trimmedId,
    });
  }

  function handleResetFilters(): void {
    setDraftEntityType("");
    setDraftAction("");
    setDraftEntityId("");
    setFilterError(null);
    setPage(1);
    setAppliedFilters({ entityType: "", action: "", entityId: "" });
  }

  function handlePresetSelect(preset: string): void {
    const trimmedId = draftEntityId.trim();
    if (trimmedId && !UUID_REGEX.test(trimmedId)) {
      setFilterError(t("auditLogs.invalidEntityUuid"));
      return;
    }
    setFilterError(null);
    setDraftEntityType(preset);
    setPage(1);
    setAppliedFilters({
      entityType: preset,
      action: draftAction.trim().toUpperCase(),
      entityId: trimmedId,
    });
  }

  if (!canReadAuditLogs) {
    return (
      <div className="space-y-4">
        <PageHeader
          compact
          eyebrow={t("domains.admin")}
          title={t("pages.auditLogs.title")}
          subtitle={t("pages.auditLogs.subtitle")}
        />
        <PermissionDeniedAlert permission="audit_logs.read" />
      </div>
    );
  }

  const rows = auditQuery.data?.data ?? [];
  const meta = auditQuery.data?.meta;
  const inspectedDiffs = inspectedEntry
    ? buildAuditFieldDiffs(
        inspectedEntry.oldValues as Record<string, unknown> | null | undefined,
        inspectedEntry.newValues as Record<string, unknown> | null | undefined,
      )
    : [];

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={t("pages.auditLogs.title")}
        subtitle={t("pages.auditLogs.subtitle")}
      />

      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {ENTITY_PRESETS.map((preset) => (
                <button
                  key={preset || "all"}
                  type="button"
                  onClick={() => handlePresetSelect(preset)}
                  aria-pressed={appliedFilters.entityType === preset}
                  data-active={appliedFilters.entityType === preset ? "true" : "false"}
                  className="erp-chip"
                >
                  {preset || t("auditLogs.allEventsChip")}
                </button>
              ))}
            </div>
            {meta ? (
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                {t(
                  meta.totalItems === 1
                    ? "auditLogs.matchingEventsSingular"
                    : "auditLogs.matchingEventsPlural",
                  { count: meta.totalItems },
                )}
              </span>
            ) : null}
          </div>

          <form onSubmit={handleApplyFilters} className="space-y-2.5">
            <div className="grid gap-3 md:grid-cols-12 md:items-end">
              <div className="space-y-1.5 md:col-span-3">
                <Label htmlFor="audit-entity-type">{t("auditLogs.entityTypeLabel")}</Label>
                <Input
                  id="audit-entity-type"
                  placeholder={t("auditLogs.entityTypePlaceholder")}
                  value={draftEntityType}
                  onChange={(e) => setDraftEntityType(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 md:col-span-4">
                <Label htmlFor="audit-action">{t("table.action")}</Label>
                <Input
                  id="audit-action"
                  placeholder={t("auditLogs.actionPlaceholder")}
                  value={draftAction}
                  onChange={(e) => setDraftAction(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 md:col-span-3">
                <Label htmlFor="audit-entity-id">{t("auditLogs.entityUuidLabel")}</Label>
                <Input
                  id="audit-entity-id"
                  placeholder={t("auditLogs.entityUuidPlaceholder")}
                  value={draftEntityId}
                  onChange={(e) => setDraftEntityId(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2 md:col-span-2 md:justify-end">
                <Button type="submit" size="sm" className="gap-1.5">
                  <Search className="size-3.5" aria-hidden="true" />
                  <span>{t("auditLogs.applyFiltersButton")}</span>
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  {t("actions.reset")}
                </Button>
              </div>
            </div>
            {filterError ? (
              <p
                className="text-sm font-medium text-[var(--status-danger-fg)]"
                role="status"
                aria-live="polite"
              >
                {filterError}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {auditQuery.isError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("auditLogs.unavailableTitle")}</AlertTitle>
          <AlertDescription>{auditQuery.error.message}</AlertDescription>
        </Alert>
      ) : null}

      <Card variant="worklist">
        <CardHeader className="pb-2.5">
          <div>
            <CardTitle id="audit-logs-heading">{t("auditLogs.eventsCardTitle")}</CardTitle>
            <CardDescription>{t("auditLogs.eventsCardDesc")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {auditQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={6} label={t("auditLogs.loadingLabel")} />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={t("auditLogs.emptyTitle")}
                description={t("auditLogs.emptyDesc")}
              />
            </div>
          ) : (
            <ResponsiveTableWrapper headingId="audit-logs-heading" mode="stack" flush stickyHeader>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("auditLogs.colTimestamp")}</th>
                    <th>{t("table.action")}</th>
                    <th className="min-w-[130px]">{t("auditLogs.colEntity")}</th>
                    <th>{t("auditLogs.colActor")}</th>
                    <th>{t("auditLogs.colRequestId")}</th>
                    <th className="w-8" aria-label={t("auditLogs.inspectDiffButton")} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((entry) => {
                    const isOpen = inspectedEntry?.id === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        className="erp-row-clickable"
                        data-selected={isOpen ? "true" : undefined}
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            setShowRawJson(false);
                            setInspectedEntry(entry);
                          }
                        }}
                      >
                        <td
                          data-label={t("auditLogs.colTimestamp")}
                          className="text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                        >
                          {formatDisplayDateTime(entry.createdAt, locale)}
                        </td>
                        <td
                          data-label={t("table.action")}
                          data-stack-primary
                          className="font-mono text-xs font-medium text-[var(--text-primary)]"
                        >
                          <span className="rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5">
                            {entry.action}
                          </span>
                        </td>
                        <td data-label={t("auditLogs.colEntity")} className="min-w-[130px] text-xs">
                          <div className="min-w-0">
                            <div className="font-medium text-[var(--text-primary)]">
                              {entry.entityType}
                            </div>
                            <div className="font-mono text-[10.5px] text-[var(--text-muted)]">
                              {entry.entityId}
                            </div>
                          </div>
                        </td>
                        <td
                          data-label={t("auditLogs.colActor")}
                          className="text-xs whitespace-nowrap"
                        >
                          <div className="min-w-0">
                            <div>{entry.actorType}</div>
                            <div className="font-mono text-[10.5px] text-[var(--text-muted)]">
                              {entry.actorId.slice(0, 8)}...
                            </div>
                          </div>
                        </td>
                        <td
                          data-label={t("auditLogs.colRequestId")}
                          className="font-mono text-xs whitespace-nowrap text-[var(--text-secondary)]"
                        >
                          {entry.requestId}
                        </td>
                        <RowChevronCell
                          label={`${t("auditLogs.inspectDiffButton")}: ${entry.action}`}
                          onOpen={() => {
                            setShowRawJson(false);
                            setInspectedEntry(entry);
                          }}
                          dataLabel={t("auditLogs.colDiff")}
                        />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}

          {meta && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
              <span className="tabular-nums">
                {t("auditLogs.paginationSummary", {
                  page: meta.page,
                  totalPages: meta.totalPages,
                  totalItems: meta.totalItems,
                })}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t("pagination.previous")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("pagination.next")}
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <SlideOverDrawer
        open={Boolean(inspectedEntry)}
        onClose={() => {
          setShowRawJson(false);
          setInspectedEntry(null);
        }}
        title={inspectedEntry?.action ?? t("auditLogs.drawerFallbackTitle")}
        description={
          inspectedEntry ? `${inspectedEntry.entityType} · ${inspectedEntry.entityId}` : undefined
        }
        size="lg"
        testId="audit-diff-drawer"
      >
        {inspectedEntry ? (
          <div className="space-y-4">
            <div className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 text-xs sm:grid-cols-2">
              <div>
                <p className="font-semibold text-[var(--text-muted)]">
                  {t("auditLogs.colTimestamp")}
                </p>
                <p className="mt-0.5 text-[var(--text-primary)] tabular-nums">
                  {formatDisplayDateTime(inspectedEntry.createdAt, locale)}
                </p>
              </div>
              <div>
                <p className="font-semibold text-[var(--text-muted)]">{t("auditLogs.colActor")}</p>
                <p className="mt-0.5 font-mono text-[var(--text-primary)]">
                  {inspectedEntry.actorType} · {inspectedEntry.actorId}
                </p>
              </div>
              <div>
                <p className="font-semibold text-[var(--text-muted)]">{t("auditLogs.colEntity")}</p>
                <p className="mt-0.5 font-mono break-all text-[var(--text-primary)]">
                  {inspectedEntry.entityType} ({inspectedEntry.entityId})
                </p>
              </div>
              <div>
                <p className="font-semibold text-[var(--text-muted)]">
                  {t("auditLogs.colRequestId")}
                </p>
                <p className="mt-0.5 font-mono break-all text-[var(--text-primary)]">
                  {inspectedEntry.requestId}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("auditLogs.fieldChangesHeading", { count: inspectedDiffs.length })}
              </h3>
              {inspectedDiffs.length === 0 ? (
                <p className="erp-surface-subtle rounded-[var(--radius-md)] p-4 text-center text-xs text-[var(--text-muted)]">
                  {t("auditLogs.noFieldChanges")}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[11px] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3 py-2">{t("auditLogs.diffColField")}</th>
                        <th className="px-3 py-2">{t("auditLogs.diffColChange")}</th>
                        <th className="px-3 py-2">{t("auditLogs.diffColBefore")}</th>
                        <th className="px-3 py-2">{t("auditLogs.diffColAfter")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {inspectedDiffs.map((diff) => {
                        const badgeClass =
                          diff.kind === "ADDED"
                            ? "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                            : diff.kind === "REMOVED"
                              ? "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                              : diff.kind === "CHANGED"
                                ? "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                                : "bg-[var(--bg-surface-muted)] text-[var(--text-muted)]";
                        const kindLabel =
                          diff.kind === "ADDED"
                            ? t("auditLogs.diffKindAdded")
                            : diff.kind === "REMOVED"
                              ? t("auditLogs.diffKindRemoved")
                              : diff.kind === "CHANGED"
                                ? t("auditLogs.diffKindChanged")
                                : t("auditLogs.diffKindUnchanged");
                        return (
                          <tr key={diff.field} className="align-top">
                            <td className="px-3 py-2 font-mono font-medium text-[var(--text-primary)]">
                              {diff.field}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-block rounded-[var(--radius-pill)] px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                              >
                                {kindLabel}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-mono break-all text-[var(--text-secondary)]">
                              {diff.before}
                            </td>
                            <td className="px-3 py-2 font-mono break-all text-[var(--text-primary)]">
                              {diff.after}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <details
              className="erp-disclosure"
              open={showRawJson}
              onToggle={(e) => setShowRawJson(e.currentTarget.open)}
            >
              <summary className="cursor-pointer text-xs font-semibold text-[var(--text-secondary)]">
                {t("auditLogs.rawJsonSummary")}
              </summary>
              {showRawJson ? (
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-semibold text-[var(--text-muted)]">
                      {t("auditLogs.oldValuesLabel")}
                    </p>
                    <pre className="erp-surface-subtle max-h-64 overflow-auto rounded-[var(--radius-control-web)] p-2 font-mono text-xs text-[var(--text-primary)]">
                      {inspectedEntry.oldValues
                        ? JSON.stringify(inspectedEntry.oldValues, null, 2)
                        : "null"}
                    </pre>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold text-[var(--text-muted)]">
                      {t("auditLogs.newValuesLabel")}
                    </p>
                    <pre className="erp-surface-subtle max-h-64 overflow-auto rounded-[var(--radius-control-web)] p-2 font-mono text-xs text-[var(--text-primary)]">
                      {inspectedEntry.newValues
                        ? JSON.stringify(inspectedEntry.newValues, null, 2)
                        : "null"}
                    </pre>
                  </div>
                </div>
              ) : null}
            </details>
          </div>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
