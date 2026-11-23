import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-5 px-4 py-8">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase dark:text-blue-400">
          Duwun Star Shop ERP · ဓူဝံကြယ် ဆိုင်စီမံခန့်ခွဲမှု စနစ်
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
          Electrical &amp; Electronics Retail &amp; Wholesale ERP
        </h1>
        <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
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
        <CardContent className="flex flex-wrap gap-2">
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
