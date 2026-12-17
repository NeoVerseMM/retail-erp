"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PageHeader, StatusBadge } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  buildCustomerHandoffSummary,
  deriveDomainCodeFromSlug,
  generateTemporaryOwnerPassword,
  resolveRecommendedCurrencyScale,
  slugifyShopName,
} from "@/features/platform/platform-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { useToast } from "@/providers/toast-provider";

type PlatformTenantDto = components["schemas"]["PlatformTenantDto"];
type TenantStatus = "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";

export default function PlatformRegisterTenantPage() {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const { pushToast } = useToast();

  const [shopName, setShopName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [domainCode, setDomainCode] = useState("");
  const [domainTouched, setDomainTouched] = useState(false);
  const [defaultCurrency, setDefaultCurrency] = useState("MMK");
  const [currencyScale, setCurrencyScale] = useState("0");
  const [timezone, setTimezone] = useState("Asia/Yangon");
  const [status, setStatus] = useState<TenantStatus>("ACTIVE");
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [trialDays, setTrialDays] = useState("14");
  const [gracePeriodDays, setGracePeriodDays] = useState("7");
  const [planCode, setPlanCode] = useState("");
  const [dbKey, setDbKey] = useState("");
  const [mainBranchName, setMainBranchName] = useState("Main Shop");

  const [ownerFullName, setOwnerFullName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [createdTenant, setCreatedTenant] = useState<PlatformTenantDto | null>(null);

  const plansQuery = useQuery({
    queryKey: ["platform", "plans"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/plans");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadPlansError")));
      }
      return data;
    },
  });

  const overviewQuery = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/overview");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadOverviewError")));
      }
      return data;
    },
  });

  const activePlans = (plansQuery.data ?? []).filter((plan) => plan.isActive);
  const configuredDbKeys = overviewQuery.data?.configuredDbKeys ?? [];
  const effectivePlanCode = planCode || activePlans[0]?.code || "starter";
  const effectiveDbKey =
    dbKey ||
    configuredDbKeys.find((entry) => entry.isDefault)?.dbKey ||
    configuredDbKeys[0]?.dbKey ||
    "";

  const createTenantMutation = useMutation({
    mutationFn: async () => {
      const parsedScale = Number.parseInt(currencyScale, 10);
      const { data, error } = await apiClient.POST("/api/v1/platform/tenants", {
        body: {
          name: shopName.trim(),
          slug: slug.trim().toLowerCase(),
          ...(domainCode.trim() ? { domainCode: domainCode.trim().toUpperCase() } : {}),
          defaultCurrency: defaultCurrency.trim().toUpperCase(),
          ...(Number.isInteger(parsedScale) ? { currencyScale: parsedScale } : {}),
          timezone: timezone.trim(),
          status,
          planCode: effectivePlanCode,
          billingCycle,
          ...(status === "TRIAL" && Number.isInteger(Number.parseInt(trialDays, 10))
            ? { trialDays: Number.parseInt(trialDays, 10) }
            : {}),
          ...(Number.isInteger(Number.parseInt(gracePeriodDays, 10))
            ? { gracePeriodDays: Number.parseInt(gracePeriodDays, 10) }
            : {}),
          ...(effectiveDbKey ? { dbKey: effectiveDbKey } : {}),
          mainBranchName: mainBranchName.trim() || "Main Shop",
          ownerFullName: ownerFullName.trim(),
          ownerEmail: ownerEmail.trim().toLowerCase(),
          ...(ownerPhone.trim() ? { ownerPhone: ownerPhone.trim() } : {}),
          ownerPassword,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.createShopError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setFormError(null);
      setCreatedTenant(created);
      pushToast({
        title: t("platform.createShopSuccessToast", { name: created.name }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["platform"] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : t("platform.createShopError"));
    },
  });

  function handleShopNameChange(nextName: string): void {
    setShopName(nextName);
    if (!slugTouched) {
      const autoSlug = slugifyShopName(nextName);
      setSlug(autoSlug);
      if (!domainTouched) {
        setDomainCode(deriveDomainCodeFromSlug(autoSlug));
      }
    }
  }

  function handleSlugChange(nextSlug: string): void {
    setSlugTouched(true);
    setSlug(nextSlug);
    if (!domainTouched) {
      setDomainCode(deriveDomainCodeFromSlug(nextSlug));
    }
  }

  function handleCurrencyChange(nextCurrency: string): void {
    setDefaultCurrency(nextCurrency);
    setCurrencyScale(String(resolveRecommendedCurrencyScale(nextCurrency)));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    if (shopName.trim().length < 2) {
      setFormError(t("platform.validationShopName"));
      return;
    }
    if (slug.trim().length < 3) {
      setFormError(t("platform.validationSlug"));
      return;
    }
    if (!ownerFullName.trim() || !ownerEmail.trim() || ownerPassword.length < 10) {
      setFormError(t("platform.validationOwnerFields"));
      return;
    }
    createTenantMutation.mutate();
  }

  async function handleCopyHandoff(): Promise<void> {
    if (!createdTenant) {
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const loginUrl = `${origin}/login?domain=${encodeURIComponent(createdTenant.domainCode)}&email=${encodeURIComponent(createdTenant.owner?.email ?? ownerEmail)}`;
    const summary = buildCustomerHandoffSummary({
      shopName: createdTenant.name,
      loginUrl,
      domainCode: createdTenant.domainCode,
      ownerEmail: createdTenant.owner?.email ?? ownerEmail,
      planName: createdTenant.activeSubscription?.planName ?? effectivePlanCode,
    });
    try {
      await navigator.clipboard.writeText(summary);
      pushToast({ title: t("platform.handoffCopiedToast"), variant: "info" });
    } catch {
      pushToast({ title: t("platform.handoffCopyFailedToast"), variant: "warning" });
    }
  }

  return (
    <div className="space-y-4" data-testid="platform-register-tenant-page">
      <PageHeader
        compact
        eyebrow={t("platform.consoleTitle")}
        title={t("platform.registerShopTitle")}
        subtitle={t("platform.registerShopSubtitle")}
        backHref="/platform/tenants"
        backLabel={t("platform.backToShopsLabel")}
        breadcrumbs={[
          { label: t("platform.navTenants"), href: "/platform/tenants" },
          { label: t("platform.registerShopButton") },
        ]}
      />

      {createdTenant ? (
        <Card data-testid="platform-shop-created-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[var(--status-success-fg)]">
              <CheckCircle2 className="size-5" aria-hidden="true" />
              <span>{t("platform.shopCreatedTitle")}</span>
            </CardTitle>
            <CardDescription>{t("platform.shopCreatedDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("platform.colShopName")}
                </p>
                <p className="erp-type-label">{createdTenant.name}</p>
              </div>
              <div>
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("auth.domainCodeLabel")}
                </p>
                <p className="erp-type-label font-mono">{createdTenant.domainCode}</p>
              </div>
              <div>
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("platform.colOwnerContact")}
                </p>
                <p className="erp-type-label">{createdTenant.owner?.email ?? ownerEmail}</p>
              </div>
              <div>
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("platform.colDbKey")}
                </p>
                <div className="flex items-center gap-2">
                  <span className="erp-type-label font-mono">
                    {createdTenant.database?.dbKey ?? effectiveDbKey}
                  </span>
                  <StatusBadge status={createdTenant.status} />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="button" size="sm" onClick={() => void handleCopyHandoff()}>
                <Copy className="size-3.5" aria-hidden="true" />
                <span>{t("platform.copyHandoffButton")}</span>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href={`/platform/tenants/${createdTenant.id}`}>
                  {t("platform.openShopDetailButton")}
                </Link>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCreatedTenant(null);
                  setShopName("");
                  setSlug("");
                  setSlugTouched(false);
                  setDomainCode("");
                  setDomainTouched(false);
                  setOwnerFullName("");
                  setOwnerEmail("");
                  setOwnerPhone("");
                  setOwnerPassword("");
                }}
              >
                {t("platform.registerAnotherShopButton")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" data-testid="register-shop-form">
          {formError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Shop Profile & Localization */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2
                    className="size-4 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("platform.shopDetailsSectionTitle")}</span>
                </CardTitle>
                <CardDescription>{t("platform.shopDetailsSectionDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="shop-name">{t("platform.shopNameLabel")}</Label>
                  <Input
                    id="shop-name"
                    data-testid="register-shop-name"
                    required
                    placeholder={t("platform.shopNamePlaceholder")}
                    value={shopName}
                    onChange={(event) => handleShopNameChange(event.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-slug">{t("platform.shopSlugLabel")}</Label>
                  <Input
                    id="shop-slug"
                    data-testid="register-shop-slug"
                    required
                    className="font-mono"
                    placeholder={t("platform.shopSlugPlaceholder")}
                    value={slug}
                    onChange={(event) => handleSlugChange(event.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-domain-code">{t("auth.domainCodeLabel")}</Label>
                  <Input
                    id="shop-domain-code"
                    data-testid="register-shop-domain"
                    required
                    className="font-mono uppercase"
                    placeholder={t("platform.domainCodePlaceholder")}
                    value={domainCode}
                    onChange={(event) => {
                      setDomainTouched(true);
                      setDomainCode(event.target.value.toUpperCase());
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-currency">{t("platform.currencyLabel")}</Label>
                  <Select
                    id="shop-currency"
                    value={defaultCurrency}
                    onChange={(event) => handleCurrencyChange(event.target.value)}
                  >
                    <option value="MMK">MMK (Myanmar Kyat · 0dp)</option>
                    <option value="USD">USD (US Dollar · 2dp)</option>
                    <option value="THB">THB (Thai Baht · 2dp)</option>
                    <option value="SGD">SGD (Singapore Dollar · 2dp)</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-currency-scale">{t("settings.currencyScaleLabel")}</Label>
                  <Select
                    id="shop-currency-scale"
                    value={currencyScale}
                    onChange={(event) => setCurrencyScale(event.target.value)}
                  >
                    <option value="0">0 (Whole currency units — Recommended for MMK)</option>
                    <option value="2">2 (Standard decimal currency)</option>
                    <option value="3">3</option>
                    <option value="4">4</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-timezone">{t("platform.timezoneLabel")}</Label>
                  <Input
                    id="shop-timezone"
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-main-branch">{t("platform.mainBranchNameLabel")}</Label>
                  <Input
                    id="shop-main-branch"
                    value={mainBranchName}
                    onChange={(event) => setMainBranchName(event.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Subscription Plan & Database Shard Selection (Phase 4) */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database
                    className="size-4 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("platform.subscriptionShardSectionTitle")}</span>
                </CardTitle>
                <CardDescription>{t("platform.subscriptionShardSectionDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="shop-plan">{t("platform.planLabel")}</Label>
                  <Select
                    id="shop-plan"
                    data-testid="register-shop-plan"
                    value={effectivePlanCode}
                    onChange={(event) => setPlanCode(event.target.value)}
                  >
                    {activePlans.length === 0 ? (
                      <option value="starter">starter</option>
                    ) : (
                      activePlans.map((plan) => (
                        <option key={plan.id} value={plan.code}>
                          {plan.name} — {formatMoneyDisplay(plan.monthlyPrice, 0, "MMK")} (
                          {plan.maxBranches}B / {plan.maxUsers}U)
                        </option>
                      ))
                    )}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-status">{t("platform.initialStatusLabel")}</Label>
                  <Select
                    id="shop-status"
                    value={status}
                    onChange={(event) => setStatus(event.target.value as TenantStatus)}
                  >
                    <option value="ACTIVE">{t("status.ACTIVE")}</option>
                    <option value="TRIAL">{t("status.TRIAL")}</option>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-billing-cycle">{t("platform.billingCycleLabel")}</Label>
                    <Select
                      id="shop-billing-cycle"
                      value={billingCycle}
                      onChange={(event) =>
                        setBillingCycle(event.target.value as "MONTHLY" | "ANNUAL")
                      }
                    >
                      <option value="MONTHLY">{t("status.MONTHLY")}</option>
                      <option value="ANNUAL">{t("status.ANNUAL")}</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-grace-days">{t("platform.gracePeriodDaysLabel")}</Label>
                    <Input
                      id="shop-grace-days"
                      type="number"
                      min={0}
                      max={60}
                      value={gracePeriodDays}
                      onChange={(event) => setGracePeriodDays(event.target.value)}
                    />
                  </div>
                </div>

                {status === "TRIAL" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-trial-days">{t("platform.trialDaysLabel")}</Label>
                    <Input
                      id="shop-trial-days"
                      type="number"
                      min={1}
                      max={90}
                      value={trialDays}
                      onChange={(event) => setTrialDays(event.target.value)}
                    />
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="shop-db-key">{t("platform.targetShardLabel")}</Label>
                  <Select
                    id="shop-db-key"
                    data-testid="register-shop-dbkey"
                    value={effectiveDbKey}
                    onChange={(event) => setDbKey(event.target.value)}
                  >
                    {configuredDbKeys.length === 0 ? (
                      <option value="">{t("platform.defaultShardOption")}</option>
                    ) : (
                      configuredDbKeys.map((entry) => (
                        <option key={entry.dbKey} value={entry.dbKey}>
                          {entry.dbKey}
                          {entry.isDefault ? ` (${t("platform.defaultBadge")})` : ""}
                        </option>
                      ))
                    )}
                  </Select>
                  <p className="erp-type-helper-text">{t("platform.targetShardHint")}</p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Shop Owner Account Bootstrap */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserPlus className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>{t("platform.ownerAccountSectionTitle")}</span>
              </CardTitle>
              <CardDescription>{t("platform.ownerAccountSectionDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="owner-full-name">{t("platform.ownerFullNameLabel")}</Label>
                <Input
                  id="owner-full-name"
                  data-testid="register-owner-name"
                  required
                  placeholder={t("platform.ownerFullNamePlaceholder")}
                  value={ownerFullName}
                  onChange={(event) => setOwnerFullName(event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="owner-email">{t("common.workEmail")}</Label>
                <Input
                  id="owner-email"
                  data-testid="register-owner-email"
                  type="email"
                  required
                  placeholder={t("platform.ownerEmailPlaceholder")}
                  value={ownerEmail}
                  onChange={(event) => setOwnerEmail(event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="owner-phone">{t("platform.ownerPhoneLabel")}</Label>
                <Input
                  id="owner-phone"
                  data-testid="register-owner-phone"
                  placeholder={t("users.phonePlaceholder")}
                  value={ownerPhone}
                  onChange={(event) => setOwnerPhone(event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="owner-password">{t("platform.ownerInitialPasswordLabel")}</Label>
                  <button
                    type="button"
                    className="erp-type-caption inline-flex items-center gap-1 text-[var(--accent-interactive)] hover:underline"
                    onClick={() => {
                      setOwnerPassword(generateTemporaryOwnerPassword());
                      setShowPassword(true);
                    }}
                  >
                    <RefreshCw className="size-3" aria-hidden="true" />
                    <span>{t("platform.generatePasswordButton")}</span>
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="owner-password"
                    data-testid="register-owner-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    placeholder={t("users.newPasswordPlaceholder")}
                    className="pr-10 font-mono"
                    value={ownerPassword}
                    onChange={(event) => setOwnerPassword(event.target.value)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute top-1/2 right-1 size-7 -translate-y-1/2"
                    aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="size-3.5" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <Button asChild type="button" variant="outline">
              <Link href="/platform/tenants">{t("common.cancel")}</Link>
            </Button>
            <Button
              type="submit"
              data-testid="register-shop-submit"
              disabled={createTenantMutation.isPending}
            >
              <KeyRound className="size-4" aria-hidden="true" />
              <span>
                {createTenantMutation.isPending
                  ? t("platform.provisioningShopButton")
                  : t("platform.provisionShopSubmitButton")}
              </span>
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
