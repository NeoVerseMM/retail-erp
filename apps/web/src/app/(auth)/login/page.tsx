import { StaffLoginForm } from "@/features/auth/staff-login-form";

export default function StaffLoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="mb-6 text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Retail ERP SaaS Platform
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Staff Administration Portal</h1>
      </div>
      <StaffLoginForm />
    </main>
  );
}
