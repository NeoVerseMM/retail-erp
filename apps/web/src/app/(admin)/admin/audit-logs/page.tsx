"use client";

import { useQuery } from "@tanstack/react-query";
import { Fragment, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminAuditLogsPage() {
  const { hasPermission } = useAuth();
  const { t } = useI18n();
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
  const [expandedId, setExpandedId] = useState<string | null>(null);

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
        throw new Error(extractApiErrorMessage(error, "Failed to load audit logs."));
      }
      return data;
    },
  });

  function handleApplyFilters(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    const trimmedId = draftEntityId.trim();
    if (trimmedId && !UUID_REGEX.test(trimmedId)) {
      setFilterError("Entity ID filter must be a valid UUID or left blank.");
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

  if (!canReadAuditLogs) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          {t.pages.auditLogs.title}
        </h1>
        <PermissionDeniedAlert permission="audit_logs.read" />
      </div>
    );
  }

  const rows = auditQuery.data?.data ?? [];
  const meta = auditQuery.data?.meta;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.domains.admin}
        title={t.pages.auditLogs.title}
        subtitle={t.pages.auditLogs.subtitle}
      />

      <Card>
        <CardHeader>
          <CardTitle>Filter Audit Trail</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleApplyFilters} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="audit-entity-type">Entity Type</Label>
                <Input
                  id="audit-entity-type"
                  placeholder="e.g. EXPENSE, SETTING, INVOICE"
                  value={draftEntityType}
                  onChange={(e) => setDraftEntityType(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="audit-action">Action</Label>
                <Input
                  id="audit-action"
                  placeholder="e.g. EXPENSE_CREATED, SETTING_UPDATED"
                  value={draftAction}
                  onChange={(e) => setDraftAction(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="audit-entity-id">Entity UUID (optional)</Label>
                <Input
                  id="audit-entity-id"
                  placeholder="Exact UUID"
                  value={draftEntityId}
                  onChange={(e) => setDraftEntityId(e.target.value)}
                />
              </div>
            </div>
            {filterError ? (
              <p className="text-sm font-medium text-red-600" role="status" aria-live="polite">
                {filterError}
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button type="submit">Apply Filters</Button>
              <Button type="button" variant="outline" onClick={handleResetFilters}>
                Reset
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {auditQuery.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Audit logs unavailable</AlertTitle>
          <AlertDescription>{auditQuery.error.message}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle id="audit-logs-heading">Audit Events</CardTitle>
          <CardDescription>
            Database triggers enforce append-only immutability on every tenant audit log entry.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ResponsiveTableWrapper headingId="audit-logs-heading">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Entity</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Request ID</th>
                  <th className="px-3 py-2">Diff</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      {auditQuery.isLoading
                        ? "Loading audit events..."
                        : "No audit log entries match the selected filter."}
                    </td>
                  </tr>
                ) : (
                  rows.map((entry) => {
                    const isExpanded = expandedId === entry.id;
                    return (
                      <Fragment key={entry.id}>
                        <tr className="border-b border-slate-100 align-top dark:border-slate-800">
                          <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                            {new Date(entry.createdAt).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                            {entry.action}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {entry.entityType}
                            </div>
                            <div className="font-mono text-slate-500 dark:text-slate-400">
                              {entry.entityId}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-xs">
                            <div>{entry.actorType}</div>
                            <div className="font-mono text-slate-500 dark:text-slate-400">
                              {entry.actorId.slice(0, 8)}...
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {entry.requestId}
                          </td>
                          <td className="px-3 py-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-expanded={isExpanded}
                              onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                            >
                              {isExpanded ? "Hide Diff" : "Inspect Diff"}
                            </Button>
                          </td>
                        </tr>
                        {isExpanded ? (
                          <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60">
                            <td colSpan={6} className="p-4">
                              <div className="grid gap-4 md:grid-cols-2">
                                <div>
                                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                                    Old Values
                                  </p>
                                  <pre className="max-h-64 overflow-auto rounded border border-slate-200 bg-white p-2 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                                    {entry.oldValues
                                      ? JSON.stringify(entry.oldValues, null, 2)
                                      : "null"}
                                  </pre>
                                </div>
                                <div>
                                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                                    New Values
                                  </p>
                                  <pre className="max-h-64 overflow-auto rounded border border-slate-200 bg-white p-2 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                                    {entry.newValues
                                      ? JSON.stringify(entry.newValues, null, 2)
                                      : "null"}
                                  </pre>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>

          {meta && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.totalItems} events)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
