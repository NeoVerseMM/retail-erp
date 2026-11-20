"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/providers/auth-provider";

export default function AdminDashboardPage() {
  const { session, hasPermission } = useAuth();

  if (!session?.tenant) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Workspace Overview</h1>
        <p className="mt-1 text-sm text-slate-600">
          Multi-tenant Staff Administration ERP workspace scoped strictly to{" "}
          <span className="font-medium text-slate-800">{session.tenant.slug}</span>.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Status</CardTitle>
            <CardDescription>Server-resolved organization profile</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p>
              <span className="font-medium text-slate-700">Name:</span> {session.tenant.name}
            </p>
            <p>
              <span className="font-medium text-slate-700">Status:</span> {session.tenant.status}
            </p>
            <p>
              <span className="font-medium text-slate-700">Timezone:</span>{" "}
              {session.tenant.timezone}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Accounting Scale</CardTitle>
            <CardDescription>Locked currency configuration (OBD-01)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p>
              <span className="font-medium text-slate-700">Currency:</span>{" "}
              {session.tenant.defaultCurrency}
            </p>
            <p>
              <span className="font-medium text-slate-700">Display decimals:</span>{" "}
              {session.tenant.currencyScale}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Staff Permissions</CardTitle>
            <CardDescription>Granted RBAC capabilities</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              <span className="font-medium text-slate-700">Active permissions:</span>{" "}
              {session.permissions.length}
            </p>
            <div className="flex flex-wrap gap-2">
              {hasPermission("sales.create") ? (
                <Button asChild size="sm">
                  <Link href="/admin/pos">Open POS</Link>
                </Button>
              ) : null}
              {hasPermission("customers.read") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/loyalty">Loyalty Program</Link>
                </Button>
              ) : null}
              {hasPermission("settings.read") || hasPermission("invoices.finalize") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/imports">Imports &amp; Migration</Link>
                </Button>
              ) : null}
              {hasPermission("branches.read") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/branches">Manage Branches</Link>
                </Button>
              ) : null}
              {hasPermission("expenses.write") || hasPermission("reports.read") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/expenses">Expenses</Link>
                </Button>
              ) : null}
              {hasPermission("reports.read") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/reports">Business Reports</Link>
                </Button>
              ) : null}
              {hasPermission("settings.read") || hasPermission("roles.read") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/settings">Settings &amp; Sequences</Link>
                </Button>
              ) : null}
              {hasPermission("audit_logs.read") ? (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/audit-logs">Audit Logs</Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
