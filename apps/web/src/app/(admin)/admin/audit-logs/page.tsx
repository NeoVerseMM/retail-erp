"use client";

import type { components } from "@retail-erp/api-client";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterDropdown,
  isInteractiveRowTarget,
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { apiClient, toApiClientError } from "@/lib/api";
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
      const { data, error, response } = await apiClient.GET("/api/v1/audit-logs", {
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
        throw toApiClientError(error, t("auditLogs.loadError"), response.status);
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
            <FilterDropdown
              ariaLabel={t("auditLogs.entityTypeLabel")}
              testId="audit-logs-entity-preset-filter"
              value={
                ENTITY_PRESETS.includes(
                  appliedFilters.entityType as (typeof ENTITY_PRESETS)[number],
                )
                  ? appliedFilters.entityType
                  : ""
              }
              options={ENTITY_PRESETS.map((preset) => ({
                value: preset,
                label: preset || t("auditLogs.allEventsChip"),
              }))}
              onChange={handlePresetSelect}
            />
            {meta ? (
              <span className="erp-type-caption">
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
                <Button
                  type="submit"
                  size="sm"
                  className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                >
                  <Search className="size-3.5" aria-hidden="true" />
                  <span>{t("auditLogs.applyFiltersButton")}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="min-h-[max(1.75rem,var(--target-size))]"
                >
                  {t("actions.reset")}
                </Button>
              </div>
            </div>
            {filterError ? (
              <p
                className="erp-type-helper-text font-medium text-[var(--status-danger-fg)]"
                role="status"
                aria-live="polite"
              >
                {filterError}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>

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
          ) : auditQuery.isError ? (
            <div className="p-4">
              <QueryErrorState
                error={auditQuery.error}
                title={t("auditLogs.unavailableTitle")}
                fallbackMessage={t("auditLogs.loadError")}
                isRetrying={auditQuery.isFetching}
                onRetry={() => auditQuery.refetch()}
                testId="audit-logs-query-error"
              />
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
                          className="erp-type-table-cell whitespace-nowrap text-[var(--text-secondary)]"
                        >
                          {formatDisplayDateTime(entry.createdAt, locale)}
                        </td>
                        <td
                          data-label={t("table.action")}
                          data-stack-primary
                          className="erp-type-table-cell font-mono font-medium"
                        >
                          <span className="rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5">
                            {entry.action}
                          </span>
                        </td>
                        <td
                          data-label={t("auditLogs.colEntity")}
                          className="erp-type-table-cell min-w-[130px]"
                        >
                          <div className="min-w-0">
                            <div className="erp-type-body-strong">{entry.entityType}</div>
                            <div className="erp-type-caption font-mono">{entry.entityId}</div>
                          </div>
                        </td>
                        <td
                          data-label={t("auditLogs.colActor")}
                          className="erp-type-table-cell whitespace-nowrap"
                        >
                          <div className="min-w-0">
                            <div>{entry.actorType}</div>
                            <div className="erp-type-caption font-mono">
                              {entry.actorId.slice(0, 8)}...
                            </div>
                          </div>
                        </td>
                        <td
                          data-label={t("auditLogs.colRequestId")}
                          className="erp-type-table-cell font-mono whitespace-nowrap text-[var(--text-secondary)]"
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
            <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-3 text-[var(--text-secondary)]">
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
                  className="min-h-[max(1.75rem,var(--target-size))]"
                >
                  {t("pagination.previous")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-[max(1.75rem,var(--target-size))]"
                >
                  {t("pagination.next")}
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ModalDialog
        open={Boolean(inspectedEntry)}
        onClose={() => {
          setShowRawJson(false);
          setInspectedEntry(null);
        }}
        title={inspectedEntry?.action ?? t("auditLogs.drawerFallbackTitle")}
        description={
          inspectedEntry ? `${inspectedEntry.entityType} · ${inspectedEntry.entityId}` : undefined
        }
        maxWidthClassName="max-w-3xl"
        testId="audit-diff-modal"
      >
        {inspectedEntry ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField
                label={t("auditLogs.colTimestamp")}
                value={formatDisplayDateTime(inspectedEntry.createdAt, locale)}
              />
              <DetailField
                label={t("auditLogs.colActor")}
                value={`${inspectedEntry.actorType} · ${inspectedEntry.actorId}`}
                mono
              />
              <DetailField
                label={t("auditLogs.colEntity")}
                value={`${inspectedEntry.entityType} (${inspectedEntry.entityId})`}
                mono
              />
              <DetailField
                label={t("auditLogs.colRequestId")}
                value={inspectedEntry.requestId}
                mono
              />
            </DetailSummaryGrid>

            <div className="space-y-2">
              <h3 id="audit-diff-heading" className="erp-type-subsection-title">
                {t("auditLogs.fieldChangesHeading", { count: inspectedDiffs.length })}
              </h3>
              {inspectedDiffs.length === 0 ? (
                <p className="erp-surface-subtle erp-type-helper-text rounded-[var(--radius-md)] p-4 text-center">
                  {t("auditLogs.noFieldChanges")}
                </p>
              ) : (
                <ResponsiveTableWrapper headingId="audit-diff-heading" mode="stack">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">{t("auditLogs.diffColField")}</th>
                        <th scope="col">{t("auditLogs.diffColChange")}</th>
                        <th scope="col">{t("auditLogs.diffColBefore")}</th>
                        <th scope="col">{t("auditLogs.diffColAfter")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inspectedDiffs.map((diff) => {
                        const kindTone =
                          diff.kind === "ADDED"
                            ? "success"
                            : diff.kind === "REMOVED"
                              ? "danger"
                              : diff.kind === "CHANGED"
                                ? "warning"
                                : "neutral";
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
                            <td
                              data-label={t("auditLogs.diffColField")}
                              data-stack-primary
                              className="erp-type-table-cell font-mono font-medium"
                            >
                              {diff.field}
                            </td>
                            <td data-label={t("auditLogs.diffColChange")}>
                              <StatusBadge status={diff.kind} tone={kindTone} label={kindLabel} />
                            </td>
                            <td
                              data-label={t("auditLogs.diffColBefore")}
                              className="erp-type-table-cell font-mono break-all text-[var(--text-secondary)]"
                            >
                              {diff.before}
                            </td>
                            <td
                              data-label={t("auditLogs.diffColAfter")}
                              className="erp-type-table-cell font-mono break-all"
                            >
                              {diff.after}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </div>

            <details
              className="erp-disclosure"
              open={showRawJson}
              onToggle={(e) => setShowRawJson(e.currentTarget.open)}
            >
              <summary className="erp-type-label cursor-pointer">
                {t("auditLogs.rawJsonSummary")}
              </summary>
              {showRawJson ? (
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div>
                    <p className="erp-type-label mb-1 text-[var(--text-muted)]">
                      {t("auditLogs.oldValuesLabel")}
                    </p>
                    <pre className="erp-surface-subtle erp-type-table-cell max-h-64 overflow-auto rounded-[var(--radius-control-web)] p-2 font-mono">
                      {inspectedEntry.oldValues
                        ? JSON.stringify(inspectedEntry.oldValues, null, 2)
                        : "null"}
                    </pre>
                  </div>
                  <div>
                    <p className="erp-type-label mb-1 text-[var(--text-muted)]">
                      {t("auditLogs.newValuesLabel")}
                    </p>
                    <pre className="erp-surface-subtle erp-type-table-cell max-h-64 overflow-auto rounded-[var(--radius-control-web)] p-2 font-mono">
                      {inspectedEntry.newValues
                        ? JSON.stringify(inspectedEntry.newValues, null, 2)
                        : "null"}
                    </pre>
                  </div>
                </div>
              ) : null}
            </details>

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowRawJson(false);
                  setInspectedEntry(null);
                }}
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
