import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-8 px-6 py-16">
      <div className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Duwun Star Shop ERP · ဓူဝံကြယ် ဆိုင်စီမံခန့်ခွဲမှု စနစ်
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-slate-50">
          Electrical &amp; Electronics Retail &amp; Wholesale ERP
        </h1>
        <p className="max-w-2xl text-base text-slate-600 dark:text-slate-300">
          Manage branches, inventory, suppliers, POS counter sales, invoices, KBZPay/WavePay
          receipts, expenses, and financial reports across your retail and wholesale branches.
        </p>
      </div>

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Shop Management &amp; POS Web Portal</CardTitle>
          <CardDescription>
            Choose Owner / Manager sign in for back-office controls or Staff / Cashier sign in for
            counter POS.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/login/admin">Admin / Owner Login</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/login/staff">Staff / Cashier Login</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/admin">Open Workspace</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
