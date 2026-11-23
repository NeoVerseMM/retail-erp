import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center gap-5 px-4 py-8">
      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--accent-interactive)]">
          Duwun Star Shop ERP · ဓူဝံကြယ် ဆိုင်စီမံခန့်ခွဲမှု စနစ်
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Electrical &amp; Electronics Retail &amp; Wholesale ERP
        </h1>
        <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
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
