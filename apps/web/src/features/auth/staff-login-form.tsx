"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/providers/auth-provider";
import { staffLoginSchema, type StaffLoginFormValues } from "./staff-login.schema";

export function StaffLoginForm() {
  const router = useRouter();
  const { session, isLoading, login, switchTenant } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [switchingTenantId, setSwitchingTenantId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StaffLoginFormValues>({
    resolver: zodResolver(staffLoginSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    defaultValues: {
      email: "",
      password: "",
    },
  });

  useEffect(() => {
    if (
      !isLoading &&
      session &&
      session.actorType === "STAFF" &&
      !session.requiresTenantSelection
    ) {
      router.replace("/admin");
    }
  }, [isLoading, router, session]);

  const liveErrorMessage = [errors.email?.message, errors.password?.message]
    .filter((msg): msg is string => typeof msg === "string" && msg.length > 0)
    .join(" ");

  async function onSubmit(values: StaffLoginFormValues): Promise<void> {
    setServerError(null);
    try {
      const nextSession = await login(values.email, values.password);
      if (!nextSession.requiresTenantSelection && nextSession.actorType === "STAFF") {
        router.replace("/admin");
      }
    } catch (error) {
      setServerError(
        error instanceof Error ? error.message : "Unable to sign in. Please verify credentials.",
      );
    }
  }

  async function handleSelectTenant(tenantId: string): Promise<void> {
    setServerError(null);
    setSwitchingTenantId(tenantId);
    try {
      await switchTenant(tenantId);
      router.replace("/admin");
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Failed to select shop workspace.");
    } finally {
      setSwitchingTenantId(null);
    }
  }

  if (session?.requiresTenantSelection) {
    return (
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Select Shop Workspace</CardTitle>
          <CardDescription>
            Signed in as {session.user.email}. Choose which retail workspace to open.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {serverError ? (
            <Alert variant="destructive">
              <AlertTitle>Workspace Error</AlertTitle>
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-2">
            {session.memberships.map((membership) => (
              <Button
                key={membership.membershipId}
                type="button"
                variant="outline"
                className="flex h-auto w-full items-center justify-between px-4 py-3 text-left"
                disabled={switchingTenantId !== null || membership.tenantStatus === "SUSPENDED"}
                onClick={() => void handleSelectTenant(membership.tenantId)}
              >
                <span className="flex items-center gap-3">
                  <Store className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span>
                    <span className="block font-medium text-slate-900 dark:text-slate-100">
                      {membership.tenantName}
                    </span>
                    {membership.tenantNameSecondary ? (
                      <span className="font-myanmar block text-xs text-slate-600 dark:text-slate-300">
                        {membership.tenantNameSecondary}
                      </span>
                    ) : null}
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {membership.tenantSlug} · {membership.workspaceMode} ·{" "}
                      {membership.defaultCurrency}
                    </span>
                  </span>
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {membership.tenantStatus === "SUSPENDED" ? "Suspended" : "Open"}
                </span>
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Staff Admin ERP Sign In</CardTitle>
        <CardDescription>
          Sign in with your staff work email and password to manage branches, inventory, sales, and
          reports.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div aria-live="polite" className="sr-only">
          {liveErrorMessage}
        </div>

        {serverError ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>Sign-in failed</AlertTitle>
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="staff-email">Work email</Label>
            <p id="staff-email-hint" className="text-xs text-slate-500 dark:text-slate-400">
              Use your registered staff admin email (e.g., owner@duwun-star.local or
              owner@pilot-electronics.local).
            </p>
            <Input
              id="staff-email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "staff-email-error" : "staff-email-hint"}
              {...register("email")}
            />
            {errors.email?.message ? (
              <p
                id="staff-email-error"
                className="text-xs font-medium text-red-600 dark:text-red-400"
              >
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="staff-password">Password</Label>
            <p id="staff-password-hint" className="text-xs text-slate-500 dark:text-slate-400">
              Minimum 8 characters. Customer accounts sign in via the mobile app.
            </p>
            <div className="relative">
              <Input
                id="staff-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? "staff-password-error" : "staff-password-hint"}
                className="pr-16"
                {...register("password")}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute top-1 right-1 h-8 px-2 text-xs text-slate-600 dark:text-slate-300"
                aria-pressed={showPassword}
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Show</span>
                  </>
                )}
              </Button>
            </div>
            {errors.password?.message ? (
              <p
                id="staff-password-error"
                className="text-xs font-medium text-red-600 dark:text-red-400"
              >
                {errors.password.message}
              </p>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? "Signing in..." : "Sign in to Admin ERP"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
