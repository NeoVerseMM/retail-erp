"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";

export default function HomePage() {
  const { t } = useI18n();
  const m = t.modules.auth;

  return (
    <main className="erp-mist-canvas flex min-h-screen flex-col justify-center px-4 py-8">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--accent-interactive)]">{m.homeKicker}</p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {m.homeHeadline}
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-secondary)]">{m.homeDescription}</p>
        </div>

        <Card className="max-w-lg">
          <CardHeader>
            <CardTitle>{m.homePortalTitle}</CardTitle>
            <CardDescription>{m.homePortalDesc}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/login/admin">{m.homeAdminLogin}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/login/staff">{m.homeStaffLogin}</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/admin">{m.homeOpenWorkspace}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
