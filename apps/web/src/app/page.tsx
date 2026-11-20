import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-8 px-6 py-16">
      <div className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Retail ERP SaaS Platform
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Multi-Tenant Staff Administration ERP
        </h1>
        <p className="max-w-2xl text-base text-slate-600">
          Manage branches, inventory, suppliers, POS sales, invoices, payments, receipts, expenses,
          and reports with PostgreSQL Row Level Security. Customer Portal workflows run exclusively
          on the native iOS and Android Flutter mobile apps.
        </p>
      </div>

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Staff Admin Web Portal</CardTitle>
          <CardDescription>Sign in using your shop email and password credentials.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Button asChild>
            <Link href="/login">Staff Admin Login</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin">Open Workspace</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
