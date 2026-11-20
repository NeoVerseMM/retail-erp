"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";

interface AdminLayoutProps {
  readonly children: ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, isLoading, logout, hasPermission } = useAuth();

  useEffect(() => {
    if (
      !isLoading &&
      (!session || session.requiresTenantSelection || session.actorType !== "STAFF")
    ) {
      router.replace("/login");
    }
  }, [isLoading, router, session]);

  async function handleSignOut(): Promise<void> {
    await logout();
    router.replace("/login");
  }

  if (isLoading || !session || session.actorType !== "STAFF" || !session.tenant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Verifying staff workspace session...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-slate-900">{session.tenant.name}</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              {session.tenant.defaultCurrency} ({session.tenant.currencyScale} decimals)
            </span>
          </div>

          <nav className="flex items-center gap-4 text-sm text-slate-600">
            <Link
              href="/admin"
              className={
                pathname === "/admin" ? "font-semibold text-slate-900" : "hover:text-slate-900"
              }
            >
              Overview
            </Link>
            {hasPermission("branches.read") ? (
              <Link
                href="/admin/branches"
                className={
                  pathname === "/admin/branches"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Branches
              </Link>
            ) : null}
            {hasPermission("users.read") ? (
              <Link
                href="/admin/users"
                className={
                  pathname === "/admin/users"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Staff
              </Link>
            ) : null}
            {hasPermission("products.read") ? (
              <Link
                href="/admin/catalog"
                className={
                  pathname === "/admin/catalog"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Catalog
              </Link>
            ) : null}
            {hasPermission("inventory.read") ? (
              <Link
                href="/admin/inventory"
                className={
                  pathname === "/admin/inventory"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Inventory
              </Link>
            ) : null}
            {hasPermission("purchases.read") ? (
              <Link
                href="/admin/purchases"
                className={
                  pathname === "/admin/purchases"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Purchases
              </Link>
            ) : null}
            {hasPermission("customers.read") ? (
              <Link
                href="/admin/customers"
                className={
                  pathname === "/admin/customers"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Customers
              </Link>
            ) : null}
            {hasPermission("sales.create") ? (
              <Link
                href="/admin/pos"
                className={
                  pathname === "/admin/pos"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                POS
              </Link>
            ) : null}
            {hasPermission("invoices.read") ? (
              <Link
                href="/admin/invoices"
                className={
                  pathname === "/admin/invoices"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Invoices
              </Link>
            ) : null}
            {hasPermission("receipts.read") ? (
              <Link
                href="/admin/payments"
                className={
                  pathname === "/admin/payments"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Payments
              </Link>
            ) : null}
            {hasPermission("customers.read") ? (
              <Link
                href="/admin/loyalty"
                className={
                  pathname === "/admin/loyalty"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Loyalty
              </Link>
            ) : null}
            {hasPermission("settings.read") || hasPermission("invoices.finalize") ? (
              <Link
                href="/admin/imports"
                className={
                  pathname === "/admin/imports"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Imports
              </Link>
            ) : null}
            {hasPermission("expenses.write") || hasPermission("reports.read") ? (
              <Link
                href="/admin/expenses"
                className={
                  pathname === "/admin/expenses"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Expenses
              </Link>
            ) : null}
            {hasPermission("reports.read") ? (
              <Link
                href="/admin/reports"
                className={
                  pathname === "/admin/reports"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Reports
              </Link>
            ) : null}
            {hasPermission("settings.read") || hasPermission("roles.read") ? (
              <Link
                href="/admin/settings"
                className={
                  pathname === "/admin/settings"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Settings
              </Link>
            ) : null}
            {hasPermission("audit_logs.read") ? (
              <Link
                href="/admin/audit-logs"
                className={
                  pathname === "/admin/audit-logs"
                    ? "font-semibold text-slate-900"
                    : "hover:text-slate-900"
                }
              >
                Audit
              </Link>
            ) : null}
            <span className="text-xs text-slate-500">{session.user.email}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void handleSignOut()}>
              Sign out
            </Button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
