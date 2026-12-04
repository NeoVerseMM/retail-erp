"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Hash, ImagePlus, Plus, ShieldCheck, Sliders, Store, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ShopBrandMark } from "@/components/erp-shell/shop-brand-mark";
import { isInteractiveRowTarget, PageHeader, RowChevronCell } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import {
  isValidShopLogoDataUrl,
  resizeImageFileToLogoDataUrl,
  validateLogoFile,
} from "@/features/settings/shop-logo-helpers";
import { RoleEditorDrawer } from "@/features/users/role-editor-drawer";
import { isProtectedOwnerRole, type RoleItemDto } from "@/features/users/permission-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { areEquivalentBilingualLabels } from "@/i18n/helpers";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { ROLE_QUERY_KEYS } from "@/lib/query-keys";
import { DEFAULT_MONEY_DISPLAY_SCALE, DEFAULT_QUANTITY_DISPLAY_SCALE } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";
import { useToast } from "@/providers/toast-provider";
import type {
  AppLocale,
  NavigationLayout,
  TableDensity,
  ThemePreference,
} from "@/providers/preferences-helpers";

type NumberSequenceDto = components["schemas"]["NumberSequenceDto"];
type SettingEntryDto = components["schemas"]["SettingEntryDto"];
type SettingUpdateItemDto = components["schemas"]["SettingUpdateItemDto"];
type ShopProfileResponseDto = components["schemas"]["ShopProfileResponseDto"];
type UpdateShopProfileDto = components["schemas"]["UpdateShopProfileDto"];

const DEFAULT_TIMEZONES = ["Asia/Yangon", "Asia/Bangkok", "Asia/Singapore", "UTC"] as const;

function readSettingBoolean(
  entries: readonly SettingEntryDto[],
  key: string,
  fallback: boolean,
): boolean {
  const entry = entries.find((item) => item.key === key);
  const raw = entry?.value?.["enabled"];
  return typeof raw === "boolean" ? raw : fallback;
}

function readSettingString(
  entries: readonly SettingEntryDto[],
  key: string,
  field: string,
  fallback: string,
): string {
  const entry = entries.find((item) => item.key === key);
  const raw = entry?.value?.[field];
  return typeof raw === "string" ? raw : fallback;
}

function readSettingNumber(
  entries: readonly SettingEntryDto[],
  key: string,
  field: string,
  fallback: number,
): number {
  const entry = entries.find((item) => item.key === key);
  const raw = entry?.value?.[field];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : fallback;
}

export default function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission, applyTenantProfile } = useAuth();
  const { preferences, systemTheme, isSaving, updatePreferences } = usePreferences();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canReadSettings = hasPermission("settings.read");
  const canWriteSettings = hasPermission("settings.write");
  const canReadRoles = hasPermission("roles.read");
  const canWriteRoles = hasPermission("roles.write");
  const canReadBranches = hasPermission("branches.read");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Shop profile branding draft overrides over server values
  const [shopDraft, setShopDraft] = useState<UpdateShopProfileDto>({});
  const [logoError, setLogoError] = useState<string | null>(null);
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const logoFileInputRef = useRef<HTMLInputElement>(null);

  // Tenant settings draft overrides over server values
  const [settingsDraft, setSettingsDraft] = useState<{
    currencyCode?: string;
    currencyScale?: string;
    quantityScale?: string;
    allowNegativeStock?: boolean;
    requireManagerPin?: boolean;
    defaultTaxRate?: string;
    receiptFooterNote?: string;
    voidWindowHours?: string;
  }>({});

  // Number sequence edit dialog state
  const [editingSeq, setEditingSeq] = useState<NumberSequenceDto | null>(null);
  const [seqPrefix, setSeqPrefix] = useState("");
  const [seqResetPeriod, setSeqResetPeriod] = useState<"YEARLY" | "NONE">("YEARLY");
  const [seqNextValue, setSeqNextValue] = useState("1");

  // Role filter & permission drawer
  const [roleSearch, setRoleSearch] = useState("");
  const [roleDrawerState, setRoleDrawerState] = useState<{
    readonly open: boolean;
    readonly mode: "create" | "edit" | "view";
    readonly role: RoleItemDto | null;
  }>({ open: false, mode: "edit", role: null });

  const shopProfileQuery = useQuery({
    queryKey: ["shop-profile"],
    enabled: Boolean(session),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/shop-profile");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.loadShopProfileError")));
      }
      return data;
    },
  });

  const serverShop = shopProfileQuery.data;
  const shopName = shopDraft.name ?? serverShop?.name ?? session?.tenant?.name ?? "";
  const shopNameSecondary =
    shopDraft.nameSecondary !== undefined
      ? (shopDraft.nameSecondary ?? "")
      : (serverShop?.nameSecondary ?? session?.tenant?.nameSecondary ?? "");
  const shopTagline = shopDraft.tagline ?? serverShop?.tagline ?? "";
  const shopTimezone =
    shopDraft.timezone ?? serverShop?.timezone ?? session?.tenant?.timezone ?? "Asia/Yangon";
  const shopPhone = shopDraft.phone ?? serverShop?.phone ?? "";
  const shopEmail = shopDraft.email ?? serverShop?.email ?? "";
  const shopAddress = shopDraft.address ?? serverShop?.address ?? "";
  const shopTaxId = shopDraft.taxId ?? serverShop?.taxId ?? "";
  const shopFacebookPage = shopDraft.facebookPage ?? serverShop?.facebookPage ?? "";
  const shopKbzPayPhone = shopDraft.kbzPayPhone ?? serverShop?.kbzPayPhone ?? "";
  const shopKbzPayName = shopDraft.kbzPayName ?? serverShop?.kbzPayName ?? "";
  const shopWavePayPhone = shopDraft.wavePayPhone ?? serverShop?.wavePayPhone ?? "";
  const shopWavePayName = shopDraft.wavePayName ?? serverShop?.wavePayName ?? "";
  const shopReceiptHeaderNote = shopDraft.receiptHeaderNote ?? serverShop?.receiptHeaderNote ?? "";
  const shopReceiptFooterNote = shopDraft.receiptFooterNote ?? serverShop?.receiptFooterNote ?? "";
  const shopLogoUrl = shopDraft.logoUrl ?? serverShop?.logoUrl ?? "";
  const hasShopLogo = isValidShopLogoDataUrl(shopLogoUrl);

  async function handleLogoFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setLogoError(null);
    const validationError = validateLogoFile(file);
    if (validationError === "invalid-type") {
      setLogoError(t("shopProfile.logoInvalidTypeError"));
      return;
    }
    if (validationError === "too-large") {
      setLogoError(t("shopProfile.logoTooLargeError"));
      return;
    }

    setIsProcessingLogo(true);
    try {
      const dataUrl = await resizeImageFileToLogoDataUrl(file);
      setShopDraft((prev) => ({ ...prev, logoUrl: dataUrl }));
    } catch {
      setLogoError(t("shopProfile.logoProcessError"));
    } finally {
      setIsProcessingLogo(false);
    }
  }

  const timezoneOptions = DEFAULT_TIMEZONES.includes(
    shopTimezone as (typeof DEFAULT_TIMEZONES)[number],
  )
    ? DEFAULT_TIMEZONES
    : ([shopTimezone, ...DEFAULT_TIMEZONES] as const);

  const updateShopProfileMutation = useMutation({
    mutationFn: async () => {
      const trimmedName = shopName.trim();
      if (!trimmedName) {
        throw new Error(t("settings.shopNameRequiredError"));
      }
      const { data, error } = await apiClient.PATCH("/api/v1/settings/shop-profile", {
        body: {
          name: trimmedName,
          nameSecondary: shopNameSecondary.trim() ? shopNameSecondary.trim() : null,
          timezone: shopTimezone.trim() || "Asia/Yangon",
          tagline: shopTagline.trim(),
          phone: shopPhone.trim(),
          email: shopEmail.trim(),
          address: shopAddress.trim(),
          taxId: shopTaxId.trim(),
          facebookPage: shopFacebookPage.trim(),
          kbzPayPhone: shopKbzPayPhone.trim(),
          kbzPayName: shopKbzPayName.trim(),
          wavePayPhone: shopWavePayPhone.trim(),
          wavePayName: shopWavePayName.trim(),
          receiptHeaderNote: shopReceiptHeaderNote.trim(),
          receiptFooterNote: shopReceiptFooterNote.trim(),
          logoUrl: shopLogoUrl.trim(),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.saveShopProfileError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setFeedbackSuccess(t("shopProfile.savedNotice"));
      setShopDraft({});
      setSettingsDraft((prev) => ({ ...prev, receiptFooterNote: undefined }));
      queryClient.setQueryData(["shop-profile"], updated);
      applyTenantProfile({
        tenantId: updated.tenantId,
        name: updated.name,
        nameSecondary: updated.nameSecondary ?? null,
        timezone: updated.timezone,
      });
      void queryClient.invalidateQueries({ queryKey: ["shop-profile"] });
      void queryClient.invalidateQueries({ queryKey: ["tenant-settings"] });
      pushToast({ title: t("shopProfile.savedNotice"), variant: "success" });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("settings.saveShopProfileError"));
    },
  });

  function handleSaveShopProfileSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    updateShopProfileMutation.mutate();
  }

  const settingsQuery = useQuery({
    queryKey: ["tenant-settings"],
    enabled: canReadSettings,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.loadSettingsError")));
      }
      return data;
    },
  });

  const serverSettings = settingsQuery.data;
  const currencyCode = settingsDraft.currencyCode ?? serverSettings?.defaultCurrency ?? "MMK";
  const currencyScale =
    settingsDraft.currencyScale ??
    String(serverSettings?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE);
  const quantityScale =
    settingsDraft.quantityScale ??
    String(
      serverSettings?.quantityScale ??
        readSettingNumber(
          serverSettings?.settings ?? [],
          "inventory.quantity_scale",
          "scale",
          DEFAULT_QUANTITY_DISPLAY_SCALE,
        ),
    );
  const allowNegativeStock =
    settingsDraft.allowNegativeStock ??
    readSettingBoolean(serverSettings?.settings ?? [], "inventory.allow_negative_stock", false);
  const requireManagerPin =
    settingsDraft.requireManagerPin ??
    readSettingBoolean(
      serverSettings?.settings ?? [],
      "pos.require_manager_pin_for_override",
      true,
    );
  const defaultTaxRate =
    settingsDraft.defaultTaxRate ??
    readSettingString(
      serverSettings?.settings ?? [],
      "tax.default_rate_percent",
      "ratePercent",
      "0.00",
    );
  const receiptFooterNote =
    settingsDraft.receiptFooterNote ??
    readSettingString(serverSettings?.settings ?? [], "receipt.footer_note", "text", "");
  const voidWindowHours =
    settingsDraft.voidWindowHours ??
    String(
      readSettingNumber(serverSettings?.settings ?? [], "invoices.void_window_hours", "hours", 24),
    );

  const branchesQuery = useQuery({
    queryKey: ["settings-branches"],
    enabled: canReadSettings && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data.data;
    },
  });

  const sequencesQuery = useQuery({
    queryKey: ["tenant-number-sequences"],
    enabled: canReadSettings,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/number-sequences");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.loadSequencesError")));
      }
      return data;
    },
  });

  const rolesQuery = useQuery({
    queryKey: ["tenant-roles"],
    enabled: canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/roles");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadRoles")));
      }
      return data;
    },
  });

  const permissionsQuery = useQuery({
    queryKey: ROLE_QUERY_KEYS.permissions,
    enabled: canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/permissions");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadPermissions")));
      }
      return data;
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: async () => {
      const currentData = settingsQuery.data;
      const parsedScale = Number.parseInt(currencyScale.trim(), 10);
      const trimmedQuantityScale = quantityScale.trim();
      const parsedQuantityScale = /^\d+$/.test(trimmedQuantityScale)
        ? Number.parseInt(trimmedQuantityScale, 10)
        : Number.NaN;
      const parsedHours = Number.parseInt(voidWindowHours.trim(), 10);

      if (!Number.isInteger(parsedScale) || parsedScale < 0 || parsedScale > 4) {
        throw new Error(t("settings.currencyScaleError"));
      }
      if (
        !Number.isInteger(parsedQuantityScale) ||
        parsedQuantityScale < 0 ||
        parsedQuantityScale > 4
      ) {
        throw new Error(t("settings.quantityScaleError"));
      }
      if (!Number.isInteger(parsedHours) || parsedHours < 0 || parsedHours > 720) {
        throw new Error(t("settings.voidWindowError"));
      }

      const updates: SettingUpdateItemDto[] = [
        {
          key: "inventory.allow_negative_stock",
          value: { enabled: allowNegativeStock },
        },
        {
          key: "inventory.quantity_scale",
          value: { scale: parsedQuantityScale },
        },
        {
          key: "pos.require_manager_pin_for_override",
          value: { enabled: requireManagerPin },
        },
        {
          key: "tax.default_rate_percent",
          value: { ratePercent: defaultTaxRate.trim() },
        },
        {
          key: "receipt.footer_note",
          value: { text: receiptFooterNote.trim() },
        },
        {
          key: "invoices.void_window_hours",
          value: { hours: parsedHours },
        },
      ];

      const normalizedCode = currencyCode.trim().toUpperCase();
      if (
        !currentData ||
        normalizedCode !== currentData.defaultCurrency ||
        parsedScale !== currentData.currencyScale
      ) {
        updates.push({
          key: "finance.currency",
          value: { currency: normalizedCode, scale: parsedScale },
        });
      }

      const { data, error } = await apiClient.PATCH("/api/v1/settings", {
        body: { settings: updates },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.updateSettingsError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setFeedbackSuccess(t("settings.settingsSavedNotice"));
      setSettingsDraft({});
      queryClient.setQueryData(["tenant-settings"], updated);
      queryClient.setQueryData<ShopProfileResponseDto | undefined>(["shop-profile"], (prev) =>
        prev
          ? {
              ...prev,
              quantityScale: updated.quantityScale,
              defaultCurrency: updated.defaultCurrency,
              currencyScale: updated.currencyScale,
            }
          : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ["tenant-settings"] });
      void queryClient.invalidateQueries({ queryKey: ["shop-profile"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("settings.saveSettingsFallbackError"),
      );
    },
  });

  const updateSequenceMutation = useMutation({
    mutationFn: async () => {
      if (!editingSeq) {
        throw new Error(t("settings.noSequenceSelectedError"));
      }
      const nextVal = Number.parseInt(seqNextValue.trim(), 10);
      if (!Number.isInteger(nextVal) || nextVal < 1) {
        throw new Error(t("settings.nextSeqValueError"));
      }

      const { data, error } = await apiClient.PATCH("/api/v1/number-sequences/{id}", {
        params: { path: { id: editingSeq.id } },
        body: {
          prefix: seqPrefix.trim(),
          resetPeriod: seqResetPeriod,
          nextValue: nextVal,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("settings.updateSequenceError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingSeq(null);
      setFeedbackError(null);
      setFeedbackSuccess(
        t("settings.sequenceUpdatedNotice", {
          entityType: updated.entityType,
          prefix: updated.prefix,
          resetPeriod: updated.resetPeriod,
          nextValue: updated.nextValue,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ["tenant-number-sequences"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("settings.updateSequenceFallbackError"),
      );
    },
  });

  function handleSaveSettingsSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    updateSettingsMutation.mutate();
  }

  function handleSequenceSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    updateSequenceMutation.mutate();
  }

  const activeTenant = session?.tenant;

  const branchById = new Map(
    (branchesQuery.data ?? []).map((b) => [b.id, `${b.code} — ${b.name}`]),
  );
  const normalizedRoleFilter = roleSearch.trim().toLowerCase();
  const filteredRoles = (rolesQuery.data ?? []).filter((r) => {
    if (!normalizedRoleFilter) return true;
    return (
      r.name.toLowerCase().includes(normalizedRoleFilter) ||
      (r.description ?? "").toLowerCase().includes(normalizedRoleFilter) ||
      r.permissionCodes.some((p) => p.toLowerCase().includes(normalizedRoleFilter))
    );
  });

  const anchorItems = [
    { href: "#settings-shop-profile", label: t("shopProfile.jumpLabel"), icon: Store },
    { href: "#settings-preferences", label: t("settings.personalPreferencesTitle"), icon: Sliders },
    ...(canReadSettings
      ? [
          { href: "#settings-fiscal", label: t("settings.fiscalSectionLabel"), icon: ShieldCheck },
          { href: "#settings-sequences", label: t("settings.sequencesSectionLabel"), icon: Hash },
        ]
      : []),
    ...(canReadRoles
      ? [{ href: "#settings-roles", label: t("settings.rolesSectionLabel"), icon: Users }]
      : []),
  ];

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.admin")}
        title={t("pages.settings.title")}
        subtitle={t("pages.settings.subtitle")}
      />

      <div
        role="region"
        aria-label={t("settings.settingsSectionsAriaLabel")}
        className="erp-surface-card flex flex-wrap items-center gap-1.5 rounded-[var(--radius-card)] px-3 py-2 lg:hidden"
      >
        {anchorItems.map((item) => (
          <a key={item.href} href={item.href} data-erp-control="true" className="erp-chip">
            {item.label}
          </a>
        ))}
      </div>

      {feedbackError ? (
        <Alert variant="destructive" role="status" aria-live="polite">
          <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}
      {feedbackSuccess ? (
        <Alert role="status" aria-live="polite">
          <AlertTitle>{t("settings.savedTitle")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        <aside className="hidden lg:sticky lg:top-20 lg:col-span-3 lg:block">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="erp-type-subsection-title">{t("nav.settings")}</p>
                {activeTenant ? (
                  <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5">
                    {localizeStatus(activeTenant.workspaceMode)}
                  </span>
                ) : null}
              </div>
              <CardDescription className="truncate">
                {activeTenant?.name ?? t("settings.workspaceFallback")}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-1">
              <nav aria-label={t("settings.settingsNavAriaLabel")} className="space-y-1">
                {anchorItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.href}
                      href={item.href}
                      data-erp-control="true"
                      className="erp-type-navigation-label flex min-h-[38px] items-center gap-2 rounded-[var(--radius-pill)] px-3 py-1.5 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <Icon
                        className="size-3.5 shrink-0 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </a>
                  );
                })}
              </nav>
            </CardContent>
          </Card>
        </aside>

        <div className="min-w-0 space-y-4 lg:col-span-9">
          {/* 0. Current Shop Profile & Receipt Branding */}
          <Card id="settings-shop-profile" data-testid="shop-profile-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Store className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                <span>{t("shopProfile.cardTitle")}</span>
              </CardTitle>
              <CardDescription>{t("shopProfile.cardDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5">
              {!canWriteSettings ? (
                <p className="erp-surface-subtle erp-type-helper-text rounded-[var(--radius-md)] px-3 py-2 text-[var(--text-secondary)]">
                  {t("shopProfile.readOnlyHint")}
                </p>
              ) : null}

              {shopProfileQuery.isError ? (
                <Alert variant="destructive">
                  <AlertTitle>{t("settings.shopProfileUnavailableTitle")}</AlertTitle>
                  <AlertDescription>{shopProfileQuery.error.message}</AlertDescription>
                </Alert>
              ) : (
                <div className="grid gap-4 xl:grid-cols-12 xl:items-start">
                  <form
                    data-testid="shop-profile-form"
                    onSubmit={handleSaveShopProfileSubmit}
                    className="space-y-4 xl:col-span-7"
                  >
                    <fieldset className="space-y-2.5">
                      <legend className="erp-type-label text-[var(--text-muted)]">
                        {t("shopProfile.identityGroupTitle")}
                      </legend>

                      {/* Shop Logo Uploader */}
                      <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
                        <Label htmlFor="shop-logo-file-input">{t("shopProfile.logoLabel")}</Label>
                        <div className="flex flex-wrap items-center gap-3">
                          <ShopBrandMark
                            name={shopName || t("settings.workspaceFallback")}
                            logoUrl={shopLogoUrl}
                            size="lg"
                          />
                          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <input
                              ref={logoFileInputRef}
                              id="shop-logo-file-input"
                              data-testid="shop-logo-file-input"
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="sr-only"
                              disabled={!canWriteSettings || isProcessingLogo}
                              onChange={(e) => {
                                void handleLogoFileChange(e);
                              }}
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                data-testid="upload-shop-logo-button"
                                disabled={!canWriteSettings || isProcessingLogo}
                                onClick={() => logoFileInputRef.current?.click()}
                                className="min-h-[max(1.75rem,var(--target-size))]"
                              >
                                <ImagePlus className="size-3.5" aria-hidden="true" />
                                <span>
                                  {hasShopLogo
                                    ? t("shopProfile.changeLogoButton")
                                    : t("shopProfile.uploadLogoButton")}
                                </span>
                              </Button>
                              {hasShopLogo && canWriteSettings ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  data-testid="remove-shop-logo-button"
                                  disabled={isProcessingLogo}
                                  onClick={() => {
                                    setLogoError(null);
                                    setShopDraft((prev) => ({ ...prev, logoUrl: "" }));
                                  }}
                                  className="min-h-[max(1.75rem,var(--target-size))]"
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                  <span>{t("shopProfile.removeLogoButton")}</span>
                                </Button>
                              ) : null}
                            </div>
                            <p className="erp-type-helper-text">{t("shopProfile.logoHint")}</p>
                          </div>
                        </div>
                        {logoError ? (
                          <p
                            role="alert"
                            data-testid="shop-logo-error"
                            className="erp-type-helper-text font-medium text-[var(--status-danger-fg)]"
                          >
                            {logoError}
                          </p>
                        ) : null}
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-name">{t("shopProfile.nameLabel")}</Label>
                          <Input
                            id="shop-name"
                            name="name"
                            required
                            maxLength={120}
                            disabled={!canWriteSettings}
                            value={shopName}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, name: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-name-secondary">
                            {t("shopProfile.nameSecondaryLabel")}
                          </Label>
                          <Input
                            id="shop-name-secondary"
                            name="nameSecondary"
                            maxLength={160}
                            disabled={!canWriteSettings}
                            className="font-myanmar"
                            value={shopNameSecondary}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, nameSecondary: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-tagline">{t("shopProfile.taglineLabel")}</Label>
                          <Input
                            id="shop-tagline"
                            name="tagline"
                            maxLength={200}
                            disabled={!canWriteSettings}
                            value={shopTagline}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, tagline: e.target.value }))
                            }
                          />
                        </div>
                        <div className="min-w-0 space-y-1.5">
                          <Label htmlFor="shop-timezone">{t("shopProfile.timezoneLabel")}</Label>
                          <Select
                            id="shop-timezone"
                            name="timezone"
                            disabled={!canWriteSettings}
                            value={shopTimezone}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, timezone: e.target.value }))
                            }
                          >
                            {timezoneOptions.map((tz) => (
                              <option key={tz} value={tz}>
                                {tz}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </div>
                    </fieldset>

                    <fieldset className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5">
                      <legend className="erp-type-label text-[var(--text-muted)]">
                        {t("shopProfile.contactGroupTitle")}
                      </legend>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-phone">{t("shopProfile.phoneLabel")}</Label>
                          <Input
                            id="shop-phone"
                            name="phone"
                            type="tel"
                            maxLength={40}
                            disabled={!canWriteSettings}
                            value={shopPhone}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, phone: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-email">{t("shopProfile.emailLabel")}</Label>
                          <Input
                            id="shop-email"
                            name="email"
                            type="email"
                            maxLength={120}
                            disabled={!canWriteSettings}
                            value={shopEmail}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, email: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label htmlFor="shop-address">{t("shopProfile.addressLabel")}</Label>
                          <Input
                            id="shop-address"
                            name="address"
                            maxLength={240}
                            disabled={!canWriteSettings}
                            value={shopAddress}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, address: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-tax-id">{t("shopProfile.taxIdLabel")}</Label>
                          <Input
                            id="shop-tax-id"
                            name="taxId"
                            maxLength={80}
                            disabled={!canWriteSettings}
                            value={shopTaxId}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, taxId: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-facebook">{t("shopProfile.facebookLabel")}</Label>
                          <Input
                            id="shop-facebook"
                            name="facebookPage"
                            maxLength={120}
                            disabled={!canWriteSettings}
                            value={shopFacebookPage}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, facebookPage: e.target.value }))
                            }
                          />
                        </div>
                      </div>
                    </fieldset>

                    <fieldset className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5">
                      <legend className="erp-type-label text-[var(--text-muted)]">
                        {t("shopProfile.walletsGroupTitle")}
                      </legend>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-kbzpay-phone">
                            {t("shopProfile.kbzPayPhoneLabel")}
                          </Label>
                          <Input
                            id="shop-kbzpay-phone"
                            name="kbzPayPhone"
                            type="tel"
                            maxLength={40}
                            disabled={!canWriteSettings}
                            value={shopKbzPayPhone}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, kbzPayPhone: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-kbzpay-name">
                            {t("shopProfile.kbzPayNameLabel")}
                          </Label>
                          <Input
                            id="shop-kbzpay-name"
                            name="kbzPayName"
                            maxLength={120}
                            disabled={!canWriteSettings}
                            value={shopKbzPayName}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, kbzPayName: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-wavepay-phone">
                            {t("shopProfile.wavePayPhoneLabel")}
                          </Label>
                          <Input
                            id="shop-wavepay-phone"
                            name="wavePayPhone"
                            type="tel"
                            maxLength={40}
                            disabled={!canWriteSettings}
                            value={shopWavePayPhone}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, wavePayPhone: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-wavepay-name">
                            {t("shopProfile.wavePayNameLabel")}
                          </Label>
                          <Input
                            id="shop-wavepay-name"
                            name="wavePayName"
                            maxLength={120}
                            disabled={!canWriteSettings}
                            value={shopWavePayName}
                            onChange={(e) =>
                              setShopDraft((prev) => ({ ...prev, wavePayName: e.target.value }))
                            }
                          />
                        </div>
                      </div>
                    </fieldset>

                    <fieldset className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5">
                      <legend className="erp-type-label text-[var(--text-muted)]">
                        {t("shopProfile.receiptNotesGroupTitle")}
                      </legend>
                      <div className="grid gap-2.5">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-receipt-header">
                            {t("shopProfile.receiptHeaderNoteLabel")}
                          </Label>
                          <Input
                            id="shop-receipt-header"
                            name="receiptHeaderNote"
                            maxLength={240}
                            disabled={!canWriteSettings}
                            value={shopReceiptHeaderNote}
                            onChange={(e) =>
                              setShopDraft((prev) => ({
                                ...prev,
                                receiptHeaderNote: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-receipt-footer">
                            {t("shopProfile.receiptFooterNoteLabel")}
                          </Label>
                          <Input
                            id="shop-receipt-footer"
                            name="receiptFooterNote"
                            maxLength={500}
                            disabled={!canWriteSettings}
                            value={shopReceiptFooterNote}
                            onChange={(e) =>
                              setShopDraft((prev) => ({
                                ...prev,
                                receiptFooterNote: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                    </fieldset>

                    {canWriteSettings ? (
                      <Button
                        type="submit"
                        data-testid="save-shop-profile-button"
                        className="erp-touch-primary"
                        disabled={updateShopProfileMutation.isPending}
                      >
                        {updateShopProfileMutation.isPending
                          ? t("shopProfile.savingButton")
                          : t("shopProfile.saveButton")}
                      </Button>
                    ) : null}
                  </form>

                  {/* Compact Live Receipt Header Preview */}
                  <div
                    data-testid="shop-receipt-preview"
                    className="space-y-2 xl:sticky xl:top-20 xl:col-span-5"
                  >
                    <p className="erp-type-label text-[var(--text-muted)]">
                      {t("shopProfile.previewTitle")}
                    </p>
                    <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3.5 text-center text-[var(--text-secondary)]">
                      {hasShopLogo ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          data-testid="shop-receipt-preview-logo"
                          src={shopLogoUrl}
                          alt={t("shopProfile.logoPreviewAlt", {
                            name: shopName || t("settings.workspaceFallback"),
                          })}
                          className="mx-auto mb-1 max-h-14 max-w-28 object-contain"
                        />
                      ) : null}
                      <p className="erp-type-subsection-title font-bold">
                        {shopName || t("settings.workspaceFallback")}
                      </p>
                      {shopNameSecondary ? (
                        <p className="erp-type-label font-myanmar">{shopNameSecondary}</p>
                      ) : null}
                      {shopTagline.trim() &&
                      !areEquivalentBilingualLabels(shopTagline, shopNameSecondary) ? (
                        <p className="erp-type-caption text-[var(--text-secondary)]">
                          {shopTagline}
                        </p>
                      ) : null}
                      {shopReceiptHeaderNote ? (
                        <p className="erp-type-label inline-block rounded-[var(--radius-pill)] bg-[var(--bg-surface)] px-2.5 py-0.5">
                          {shopReceiptHeaderNote}
                        </p>
                      ) : null}
                      <div className="erp-type-caption space-y-0.5 pt-1">
                        {shopAddress ? <p>{shopAddress}</p> : null}
                        {shopPhone ? <p>{t("common.telPrefix", { phone: shopPhone })}</p> : null}
                        {shopTaxId ? <p>{t("common.regTaxPrefix", { taxId: shopTaxId })}</p> : null}
                        {shopFacebookPage ? <p>{shopFacebookPage}</p> : null}
                      </div>
                      {shopKbzPayPhone || shopWavePayPhone ? (
                        <div className="erp-type-caption mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 text-start text-[var(--text-secondary)]">
                          <p className="font-semibold text-[var(--text-secondary)]">
                            {t("shopProfile.previewWalletHeading")}
                          </p>
                          {shopKbzPayPhone ? (
                            <p className="erp-type-caption text-[var(--text-secondary)]">
                              {t("settings.previewKbzPayPrefix")}{" "}
                              <span className="font-mono tabular-nums">{shopKbzPayPhone}</span>
                              {shopKbzPayName ? ` (${shopKbzPayName})` : ""}
                            </p>
                          ) : null}
                          {shopWavePayPhone ? (
                            <p className="erp-type-caption text-[var(--text-secondary)]">
                              {t("settings.previewWavePayPrefix")}{" "}
                              <span className="font-mono tabular-nums">{shopWavePayPhone}</span>
                              {shopWavePayName ? ` (${shopWavePayName})` : ""}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      {shopReceiptFooterNote ? (
                        <p className="erp-type-caption mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 italic">
                          {shopReceiptFooterNote}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 1. My Personal ERP Preferences (Accessible to ALL authenticated staff) */}
          <Card id="settings-preferences" data-testid="personal-preferences-card">
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>{t("settings.personalPreferencesTitle")}</CardTitle>
                <CardDescription>{t("settings.personalPreferencesDesc")}</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canReadSettings ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    data-testid="open-design-system-link"
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    <Link href="/admin/design-system">{t("nav.designSystem")}</Link>
                  </Button>
                ) : null}
                <span className="erp-surface-subtle erp-type-label inline-flex items-center rounded-[var(--radius-pill)] px-2.5 py-0.5">
                  {isSaving ? t("settings.savingPreferences") : t("settings.preferencesSaved")}
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-nav-layout">{t("settings.navigationLayoutLabel")}</Label>
                  <Select
                    id="pref-nav-layout"
                    data-testid="pref-navigation-layout"
                    value={preferences.navigationLayout}
                    onChange={(e) =>
                      void updatePreferences({
                        navigationLayout: e.target.value as NavigationLayout,
                      })
                    }
                  >
                    <option value="DRAWER">{t("shell.layoutOptions.DRAWER")}</option>
                    <option value="TOP_MENU">{t("shell.layoutOptions.TOP_MENU")}</option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-theme-mode">{t("settings.themeModeLabel")}</Label>
                  <Select
                    id="pref-theme-mode"
                    data-testid="pref-theme-mode"
                    value={preferences.themeMode}
                    onChange={(e) =>
                      void updatePreferences({ themeMode: e.target.value as ThemePreference })
                    }
                  >
                    <option value="LIGHT">{t("shell.themeOptions.LIGHT")}</option>
                    <option value="DARK">{t("shell.themeOptions.DARK")}</option>
                    <option value="SYSTEM">
                      {t("settings.systemThemeOption", {
                        systemLabel: t("shell.themeOptions.SYSTEM"),
                        resolvedTheme:
                          systemTheme === "DARK"
                            ? t("settings.systemThemeDark")
                            : t("settings.systemThemeLight"),
                      })}
                    </option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-locale">{t("settings.languageLabel")}</Label>
                  <Select
                    id="pref-locale"
                    data-testid="pref-locale"
                    value={preferences.locale}
                    onChange={(e) =>
                      void updatePreferences({ locale: e.target.value as AppLocale })
                    }
                  >
                    <option value="EN">{t("settings.localeEnOption")}</option>
                    <option value="MY">{t("settings.localeMyOption")}</option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-table-density">{t("settings.tableDensityLabel")}</Label>
                  <Select
                    id="pref-table-density"
                    data-testid="pref-table-density"
                    value={preferences.tableDensity}
                    onChange={(e) =>
                      void updatePreferences({ tableDensity: e.target.value as TableDensity })
                    }
                  >
                    <option value="COMFORTABLE">{t("settings.densityOptions.COMFORTABLE")}</option>
                    <option value="COMPACT">{t("settings.densityOptions.COMPACT")}</option>
                  </Select>
                </div>
              </div>

              <label
                htmlFor="pref-sidebar-collapsed"
                className="erp-type-body flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]"
              >
                <Checkbox
                  id="pref-sidebar-collapsed"
                  checked={preferences.sidebarCollapsed}
                  onChange={(e) => void updatePreferences({ sidebarCollapsed: e.target.checked })}
                />
                {t("settings.sidebarCollapsedLabel")}
              </label>
            </CardContent>
          </Card>

          {!canReadSettings && !canReadRoles ? (
            <Alert>
              <AlertTitle>{t("settings.tenantAdminRestrictedTitle")}</AlertTitle>
              <AlertDescription>{t("settings.tenantConfigRestrictedNote")}</AlertDescription>
            </Alert>
          ) : null}

          {canReadSettings ? (
            <>
              <Card id="settings-fiscal">
                <CardHeader>
                  <CardTitle>{t("settings.fiscalCardTitle")}</CardTitle>
                  <CardDescription>
                    {t("settings.fiscalCardDesc", {
                      timezone: settingsQuery.data?.timezone ?? "Asia/Yangon",
                    })}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {settingsQuery.isError ? (
                    <Alert variant="destructive">
                      <AlertTitle>{t("settings.settingsUnavailableTitle")}</AlertTitle>
                      <AlertDescription>{settingsQuery.error.message}</AlertDescription>
                    </Alert>
                  ) : (
                    <form method="post" onSubmit={handleSaveSettingsSubmit} className="space-y-3">
                      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
                        <div className="space-y-1.5">
                          <Label htmlFor="set-currency">{t("settings.defaultCurrencyLabel")}</Label>
                          <Input
                            id="set-currency"
                            name="currencyCode"
                            maxLength={3}
                            required
                            disabled={!canWriteSettings}
                            value={currencyCode}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                currencyCode: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="set-scale">{t("settings.currencyScaleLabel")}</Label>
                          <Input
                            id="set-scale"
                            name="currencyScale"
                            inputMode="numeric"
                            required
                            disabled={!canWriteSettings}
                            value={currencyScale}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                currencyScale: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="set-quantity-scale">
                            {t("settings.quantityScaleLabel")}
                          </Label>
                          <Input
                            id="set-quantity-scale"
                            name="quantityScale"
                            inputMode="numeric"
                            required
                            disabled={!canWriteSettings}
                            value={quantityScale}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                quantityScale: e.target.value,
                              }))
                            }
                          />
                          <p className="erp-type-helper-text">{t("common.quantityScaleHelper")}</p>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="set-tax">{t("settings.defaultTaxRateLabel")}</Label>
                          <Input
                            id="set-tax"
                            name="defaultTaxRate"
                            inputMode="decimal"
                            required
                            disabled={!canWriteSettings}
                            value={defaultTaxRate}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                defaultTaxRate: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="set-void-hours">
                            {t("settings.voidWindowHoursLabel")}
                          </Label>
                          <Input
                            id="set-void-hours"
                            name="voidWindowHours"
                            inputMode="numeric"
                            required
                            disabled={!canWriteSettings}
                            value={voidWindowHours}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                voidWindowHours: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="set-footer">{t("settings.receiptFooterNoteLabel")}</Label>
                        <Input
                          id="set-footer"
                          name="receiptFooterNote"
                          maxLength={500}
                          disabled={!canWriteSettings}
                          placeholder={t("settings.receiptFooterPlaceholder")}
                          value={receiptFooterNote}
                          onChange={(e) =>
                            setSettingsDraft((prev) => ({
                              ...prev,
                              receiptFooterNote: e.target.value,
                            }))
                          }
                        />
                      </div>

                      <div className="flex flex-wrap gap-6 pt-1">
                        <label
                          htmlFor="set-neg-stock"
                          className="erp-type-body flex cursor-pointer items-center gap-2"
                        >
                          <Checkbox
                            id="set-neg-stock"
                            checked={allowNegativeStock}
                            disabled={!canWriteSettings}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                allowNegativeStock: e.target.checked,
                              }))
                            }
                          />
                          {t("settings.allowNegativeStockLabel")}
                        </label>

                        <label
                          htmlFor="set-mgr-pin"
                          className="erp-type-body flex cursor-pointer items-center gap-2"
                        >
                          <Checkbox
                            id="set-mgr-pin"
                            checked={requireManagerPin}
                            disabled={!canWriteSettings}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                requireManagerPin: e.target.checked,
                              }))
                            }
                          />
                          {t("settings.requireManagerPinLabel")}
                        </label>
                      </div>

                      {canWriteSettings ? (
                        <Button type="submit" disabled={updateSettingsMutation.isPending}>
                          {updateSettingsMutation.isPending
                            ? t("actions.saving")
                            : t("settings.saveSettingsButton")}
                        </Button>
                      ) : null}
                    </form>
                  )}
                </CardContent>
              </Card>

              <Card id="settings-sequences" variant="worklist">
                <CardHeader>
                  <CardTitle id="number-sequences-heading">
                    {t("settings.sequencesCardTitle")}
                  </CardTitle>
                  <CardDescription>{t("settings.sequencesCardDesc")}</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper
                    headingId="number-sequences-heading"
                    mode="stack"
                    flush
                    stickyHeader
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th scope="col">{t("settings.colDocumentType")}</th>
                          <th scope="col">{t("settings.colScopeBranch")}</th>
                          <th scope="col">{t("settings.colPrefix")}</th>
                          <th scope="col">{t("settings.colResetPolicy")}</th>
                          <th scope="col">{t("settings.colCurrentPeriod")}</th>
                          <th scope="col" className="text-end">
                            {t("settings.colNextValue")}
                          </th>
                          {canWriteSettings ? (
                            <th
                              scope="col"
                              className="w-8"
                              aria-label={t("settings.configureButton")}
                            />
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {(sequencesQuery.data ?? []).length === 0 ? (
                          <tr>
                            <td
                              colSpan={canWriteSettings ? 7 : 6}
                              data-stack-primary
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {sequencesQuery.isLoading
                                ? t("settings.loadingSequences")
                                : t("settings.emptySequences")}
                            </td>
                          </tr>
                        ) : (
                          (sequencesQuery.data ?? []).map((seq) => {
                            const openSeqDialog = () => {
                              setEditingSeq(seq);
                              setSeqPrefix(seq.prefix);
                              setSeqResetPeriod(seq.resetPeriod);
                              setSeqNextValue(String(seq.nextValue));
                            };
                            return (
                              <tr
                                key={seq.id}
                                className={canWriteSettings ? "erp-row-clickable" : undefined}
                                data-selected={editingSeq?.id === seq.id ? "true" : undefined}
                                onClick={
                                  canWriteSettings
                                    ? (event) => {
                                        if (!isInteractiveRowTarget(event.target)) {
                                          openSeqDialog();
                                        }
                                      }
                                    : undefined
                                }
                              >
                                <td
                                  data-label={t("settings.colDocumentType")}
                                  data-stack-primary
                                  className="erp-type-body-strong"
                                >
                                  {seq.entityType}
                                </td>
                                <td
                                  data-label={t("settings.colScopeBranch")}
                                  className="erp-type-table-cell text-[var(--text-secondary)]"
                                >
                                  {seq.branchId
                                    ? (branchById.get(seq.branchId) ?? seq.branchId)
                                    : t("settings.tenantWideScope")}
                                </td>
                                <td
                                  data-label={t("settings.colPrefix")}
                                  className="erp-type-table-cell font-mono"
                                >
                                  {seq.prefix}
                                </td>
                                <td
                                  data-label={t("settings.colResetPolicy")}
                                  className="erp-type-table-cell"
                                >
                                  {seq.resetPeriod}
                                </td>
                                <td
                                  data-label={t("settings.colCurrentPeriod")}
                                  className="erp-type-table-cell font-mono"
                                >
                                  {seq.currentPeriodKey}
                                </td>
                                <td
                                  data-label={t("settings.colNextValue")}
                                  className="erp-type-table-cell text-end font-semibold"
                                >
                                  {seq.nextValue}
                                </td>
                                {canWriteSettings ? (
                                  <RowChevronCell
                                    label={`${t("settings.configureButton")}: ${seq.entityType}`}
                                    onOpen={openSeqDialog}
                                    dataLabel={t("settings.configureButton")}
                                  />
                                ) : null}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>
            </>
          ) : null}

          {canReadRoles ? (
            <Card id="settings-roles" variant="worklist">
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle id="roles-overview-heading">{t("settings.rolesCardTitle")}</CardTitle>
                  <CardDescription>{t("settings.rolesCardDesc")}</CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-full space-y-1 sm:w-56">
                    <Label htmlFor="role-filter" className="sr-only">
                      {t("settings.filterRolesLabel")}
                    </Label>
                    <SearchInput
                      id="role-filter"
                      placeholder={t("settings.filterRolesPlaceholder")}
                      value={roleSearch}
                      onChange={(e) => setRoleSearch(e.target.value)}
                      onClear={() => setRoleSearch("")}
                      clearLabel={t("settings.clearRoleFilterLabel")}
                    />
                  </div>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    <Link href="/admin/users?tab=roles">
                      {t("staffPermissions.manageInUsersLink")}
                    </Link>
                  </Button>
                  {canWriteRoles ? (
                    <Button
                      type="button"
                      size="sm"
                      data-testid="settings-create-role-button"
                      onClick={() => setRoleDrawerState({ open: true, mode: "create", role: null })}
                      className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{t("staffPermissions.createRoleButton")}</span>
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {rolesQuery.isError ? (
                  <div className="p-4">
                    <Alert variant="destructive">
                      <AlertTitle>{t("errors.rolesUnavailable")}</AlertTitle>
                      <AlertDescription>{rolesQuery.error.message}</AlertDescription>
                    </Alert>
                  </div>
                ) : (
                  <ResponsiveTableWrapper
                    headingId="roles-overview-heading"
                    mode="stack"
                    flush
                    stickyHeader
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th scope="col">{t("table.role")}</th>
                          <th scope="col">{t("table.type")}</th>
                          <th scope="col">{t("staffPermissions.maxDiscountHeader")}</th>
                          <th scope="col">{t("table.permissions")}</th>
                          <th scope="col" className="w-8" aria-label={t("actions.viewDetails")} />
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRoles.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              data-stack-primary
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {rolesQuery.isLoading
                                ? t("settings.loadingRoles")
                                : t("settings.noMatchingRoles")}
                            </td>
                          </tr>
                        ) : (
                          filteredRoles.map((role) => {
                            const ownerRole = isProtectedOwnerRole(role);
                            const openRoleDrawer = () =>
                              setRoleDrawerState({
                                open: true,
                                mode: ownerRole || !canWriteRoles ? "view" : "edit",
                                role,
                              });
                            return (
                              <tr
                                key={role.id}
                                className="erp-row-clickable"
                                data-selected={
                                  roleDrawerState.open && roleDrawerState.role?.id === role.id
                                    ? "true"
                                    : undefined
                                }
                                onClick={(event) => {
                                  if (!isInteractiveRowTarget(event.target)) {
                                    openRoleDrawer();
                                  }
                                }}
                              >
                                <td data-label={t("table.role")} data-stack-primary>
                                  <div className="erp-type-body-strong">{role.name}</div>
                                  {role.description ? (
                                    <p className="erp-cell-clamp erp-type-caption">
                                      {role.description}
                                    </p>
                                  ) : null}
                                </td>
                                <td data-label={t("table.type")} className="erp-type-table-cell">
                                  {role.isSystem
                                    ? t("staffPermissions.systemRoleBadge")
                                    : t("staffPermissions.customRoleBadge")}
                                </td>
                                <td
                                  data-label={t("staffPermissions.maxDiscountHeader")}
                                  className="erp-type-table-cell font-medium"
                                >
                                  {role.maxDiscountPercent}%
                                </td>
                                <td data-label={t("table.permissions")}>
                                  <div className="flex flex-wrap gap-1">
                                    {role.permissionCodes.slice(0, 5).map((code) => (
                                      <span
                                        key={code}
                                        className="erp-surface-subtle erp-type-caption rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[var(--text-secondary)]"
                                      >
                                        {code}
                                      </span>
                                    ))}
                                    {role.permissionCodes.length > 5 ? (
                                      <span className="erp-surface-subtle erp-type-label rounded-[var(--radius-xs)] px-1.5 py-0.5">
                                        +{role.permissionCodes.length - 5}
                                      </span>
                                    ) : null}
                                  </div>
                                </td>
                                <RowChevronCell
                                  label={t("settings.roleActionAriaLabel", {
                                    action:
                                      ownerRole || !canWriteRoles
                                        ? t("staffPermissions.viewPermissions")
                                        : t("staffPermissions.editPermissions"),
                                    name: role.name,
                                  })}
                                  onOpen={openRoleDrawer}
                                  dataLabel={t("actions.viewDetails")}
                                />
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <ModalDialog
        open={Boolean(editingSeq)}
        onClose={() => setEditingSeq(null)}
        title={t("settings.configureSeqTitle", { entityType: editingSeq?.entityType ?? "" })}
        description={t("settings.configureSeqDesc")}
      >
        <form onSubmit={handleSequenceSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="seq-prefix">{t("settings.colPrefix")}</Label>
            <Input
              id="seq-prefix"
              name="prefix"
              required
              maxLength={32}
              value={seqPrefix}
              onChange={(e) => setSeqPrefix(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="seq-reset">{t("settings.colResetPolicy")}</Label>
              <Select
                id="seq-reset"
                name="resetPeriod"
                value={seqResetPeriod}
                onChange={(e) => setSeqResetPeriod(e.target.value as "YEARLY" | "NONE")}
              >
                <option value="YEARLY">{t("settings.resetPolicyYearly")}</option>
                <option value="NONE">{t("settings.resetPolicyNone")}</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seq-next">{t("settings.colNextValue")}</Label>
              <Input
                id="seq-next"
                name="nextValue"
                inputMode="numeric"
                required
                value={seqNextValue}
                onChange={(e) => setSeqNextValue(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingSeq(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={updateSequenceMutation.isPending}>
              {updateSequenceMutation.isPending
                ? t("actions.saving")
                : t("settings.updateSequenceButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <RoleEditorDrawer
        open={roleDrawerState.open}
        mode={roleDrawerState.mode}
        role={roleDrawerState.role}
        permissions={permissionsQuery.data ?? []}
        permissionsLoading={permissionsQuery.isLoading}
        onClose={() => setRoleDrawerState((prev) => ({ ...prev, open: false }))}
        onSaved={(saved, action) => {
          setRoleDrawerState({ open: false, mode: "edit", role: null });
          setFeedbackError(null);
          const msg =
            action === "created"
              ? t("users.roleCreatedToast", {
                  name: saved.name,
                  count: saved.permissionCodes.length,
                })
              : t("users.roleUpdatedToast", { name: saved.name });
          setFeedbackSuccess(msg);
          pushToast({ title: msg, variant: "success" });
        }}
      />
    </div>
  );
}
