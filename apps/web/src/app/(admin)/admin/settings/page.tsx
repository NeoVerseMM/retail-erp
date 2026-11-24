"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Hash,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Store,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/erp-ui";
import { DemoResetDialog } from "@/components/erp-shell/demo-reset-dialog";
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
import { RoleEditorDrawer } from "@/features/users/role-editor-drawer";
import { isProtectedOwnerRole, type RoleItemDto } from "@/features/users/permission-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { areEquivalentBilingualLabels } from "@/i18n/helpers";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { ROLE_QUERY_KEYS } from "@/lib/query-keys";
import { DEFAULT_QUANTITY_DISPLAY_SCALE } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";
import { useToast } from "@/providers/toast-provider";
import type {
  AppLocale,
  NavigationLayout,
  TableDensity,
  ThemePreference,
  WorkspaceMode,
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
  const { session, hasPermission, switchTenant, applyTenantProfile } = useAuth();
  const { preferences, systemTheme, isSaving, updatePreferences } = usePreferences();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const sp = t.shopProfile;
  const staffPerms = t.staffPermissions;
  const canReadSettings = hasPermission("settings.read");
  const canWriteSettings = hasPermission("settings.write");
  const canReadRoles = hasPermission("roles.read");
  const canWriteRoles = hasPermission("roles.write");
  const canReadBranches = hasPermission("branches.read");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [switchingTenantId, setSwitchingTenantId] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  // Shop profile branding draft overrides over server values
  const [shopDraft, setShopDraft] = useState<UpdateShopProfileDto>({});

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
        throw new Error(extractApiErrorMessage(error, "Failed to load shop profile."));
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

  const timezoneOptions = DEFAULT_TIMEZONES.includes(
    shopTimezone as (typeof DEFAULT_TIMEZONES)[number],
  )
    ? DEFAULT_TIMEZONES
    : ([shopTimezone, ...DEFAULT_TIMEZONES] as const);

  const updateShopProfileMutation = useMutation({
    mutationFn: async () => {
      const trimmedName = shopName.trim();
      if (!trimmedName) {
        throw new Error("Shop name is required.");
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
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to save shop profile."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setFeedbackSuccess(sp.savedNotice);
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
      pushToast({ title: sp.savedNotice, variant: "success" });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to save shop profile.");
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
        throw new Error(extractApiErrorMessage(error, "Failed to load tenant settings."));
      }
      return data;
    },
  });

  const serverSettings = settingsQuery.data;
  const currencyCode = settingsDraft.currencyCode ?? serverSettings?.defaultCurrency ?? "MMK";
  const currencyScale = settingsDraft.currencyScale ?? String(serverSettings?.currencyScale ?? 0);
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
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load number sequences."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load roles."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load permission catalog."));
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
        throw new Error("Currency scale must be an integer between 0 and 4.");
      }
      if (
        !Number.isInteger(parsedQuantityScale) ||
        parsedQuantityScale < 0 ||
        parsedQuantityScale > 4
      ) {
        throw new Error("Quantity decimal scale must be an integer between 0 and 4.");
      }
      if (!Number.isInteger(parsedHours) || parsedHours < 0 || parsedHours > 720) {
        throw new Error("Invoice void window must be an integer between 0 and 720 hours.");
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
        throw new Error(extractApiErrorMessage(error, "Failed to update tenant settings."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setFeedbackSuccess("Saved tenant configuration settings.");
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
      setFeedbackError(err instanceof Error ? err.message : "Failed to save settings.");
    },
  });

  const updateSequenceMutation = useMutation({
    mutationFn: async () => {
      if (!editingSeq) {
        throw new Error("No number sequence selected.");
      }
      const nextVal = Number.parseInt(seqNextValue.trim(), 10);
      if (!Number.isInteger(nextVal) || nextVal < 1) {
        throw new Error("Next sequence value must be a positive integer.");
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
        throw new Error(extractApiErrorMessage(error, "Failed to update number sequence."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingSeq(null);
      setFeedbackError(null);
      setFeedbackSuccess(
        `Updated ${updated.entityType} sequence (prefix: "${updated.prefix}", reset: ${updated.resetPeriod}, next: ${updated.nextValue}).`,
      );
      void queryClient.invalidateQueries({ queryKey: ["tenant-number-sequences"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to update sequence.");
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

  async function handleSwitchWorkspace(tenantId: string): Promise<void> {
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setSwitchingTenantId(tenantId);
    try {
      const next = await switchTenant(tenantId);
      setShopDraft({});
      setSettingsDraft({});
      setFeedbackSuccess(
        `Switched active workspace to ${next.tenant?.name ?? tenantId} (${next.tenant?.workspaceMode ?? ""}).`,
      );
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : "Failed to switch workspace.");
    } finally {
      setSwitchingTenantId(null);
    }
  }

  const activeTenant = session?.tenant;
  const activeMembership = session?.memberships.find((m) => m.tenantId === activeTenant?.id);
  const canResetSandbox =
    Boolean(activeTenant) &&
    activeTenant?.workspaceMode !== "LIVE" &&
    Boolean(activeMembership?.isOwner) &&
    canWriteSettings;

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
    { href: "#settings-shop-profile", label: sp.jumpLabel, icon: Store },
    { href: "#settings-preferences", label: t.settings.personalPreferencesTitle, icon: Sliders },
    { href: "#settings-workspaces", label: t.settings.workspacesTitle, icon: Layers },
    ...(canReadSettings
      ? [
          { href: "#settings-fiscal", label: t.settings.fiscalSectionLabel, icon: ShieldCheck },
          { href: "#settings-sequences", label: t.settings.sequencesSectionLabel, icon: Hash },
        ]
      : []),
    ...(canReadRoles
      ? [{ href: "#settings-roles", label: t.settings.rolesSectionLabel, icon: Users }]
      : []),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        compact
        eyebrow={t.domains.admin}
        title={t.pages.settings.title}
        subtitle={t.pages.settings.subtitle}
      />

      <div
        role="region"
        aria-label="Settings sections"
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
          <AlertTitle>Operation failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}
      {feedbackSuccess ? (
        <Alert role="status" aria-live="polite">
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        <aside className="hidden lg:sticky lg:top-20 lg:col-span-3 lg:block">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[var(--text-primary)]">{t.nav.settings}</p>
                {activeTenant ? (
                  <span className="rounded-[var(--radius-pill)] bg-[var(--accent-soft-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-interactive)]">
                    {localizeStatus(activeTenant.workspaceMode)}
                  </span>
                ) : null}
              </div>
              <CardDescription className="truncate text-xs">
                {activeTenant?.name ?? "Workspace"}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-1">
              <nav aria-label="Settings navigation" className="space-y-1">
                {anchorItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.href}
                      href={item.href}
                      data-erp-control="true"
                      className="flex min-h-[38px] items-center gap-2 rounded-[var(--radius-pill)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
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
                <Store className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>{sp.cardTitle}</span>
              </CardTitle>
              <CardDescription>{sp.cardDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5">
              {!canWriteSettings ? (
                <p className="erp-surface-subtle rounded-[var(--radius-md)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  {sp.readOnlyHint}
                </p>
              ) : null}

              {shopProfileQuery.isError ? (
                <Alert variant="destructive">
                  <AlertTitle>Shop profile unavailable</AlertTitle>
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
                      <legend className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                        {sp.identityGroupTitle}
                      </legend>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-name">{sp.nameLabel}</Label>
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
                          <Label htmlFor="shop-name-secondary">{sp.nameSecondaryLabel}</Label>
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
                          <Label htmlFor="shop-tagline">{sp.taglineLabel}</Label>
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
                          <Label htmlFor="shop-timezone">{sp.timezoneLabel}</Label>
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
                      <legend className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                        {sp.contactGroupTitle}
                      </legend>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-phone">{sp.phoneLabel}</Label>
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
                          <Label htmlFor="shop-email">{sp.emailLabel}</Label>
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
                          <Label htmlFor="shop-address">{sp.addressLabel}</Label>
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
                          <Label htmlFor="shop-tax-id">{sp.taxIdLabel}</Label>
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
                          <Label htmlFor="shop-facebook">{sp.facebookLabel}</Label>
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
                      <legend className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                        {sp.walletsGroupTitle}
                      </legend>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-kbzpay-phone">{sp.kbzPayPhoneLabel}</Label>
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
                          <Label htmlFor="shop-kbzpay-name">{sp.kbzPayNameLabel}</Label>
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
                          <Label htmlFor="shop-wavepay-phone">{sp.wavePayPhoneLabel}</Label>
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
                          <Label htmlFor="shop-wavepay-name">{sp.wavePayNameLabel}</Label>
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
                      <legend className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                        {sp.receiptNotesGroupTitle}
                      </legend>
                      <div className="grid gap-2.5">
                        <div className="space-y-1.5">
                          <Label htmlFor="shop-receipt-header">{sp.receiptHeaderNoteLabel}</Label>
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
                          <Label htmlFor="shop-receipt-footer">{sp.receiptFooterNoteLabel}</Label>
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
                        className="min-h-[44px]"
                        disabled={updateShopProfileMutation.isPending}
                      >
                        {updateShopProfileMutation.isPending ? sp.savingButton : sp.saveButton}
                      </Button>
                    ) : null}
                  </form>

                  {/* Compact Live Receipt Header Preview */}
                  <div
                    data-testid="shop-receipt-preview"
                    className="space-y-2 text-xs xl:sticky xl:top-20 xl:col-span-5"
                  >
                    <p className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                      {sp.previewTitle}
                    </p>
                    <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] p-3.5 text-center text-[var(--text-secondary)]">
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {shopName || "Duwun Star"}
                      </p>
                      {shopNameSecondary ? (
                        <p className="font-myanmar text-xs font-semibold text-[var(--text-secondary)]">
                          {shopNameSecondary}
                        </p>
                      ) : null}
                      {shopTagline.trim() &&
                      !areEquivalentBilingualLabels(shopTagline, shopNameSecondary) ? (
                        <p className="text-[11px] text-[var(--text-secondary)]">{shopTagline}</p>
                      ) : null}
                      {shopReceiptHeaderNote ? (
                        <p className="inline-block rounded-[var(--radius-pill)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                          {shopReceiptHeaderNote}
                        </p>
                      ) : null}
                      <div className="space-y-0.5 pt-1 text-[11px] text-[var(--text-muted)]">
                        {shopAddress ? <p>{shopAddress}</p> : null}
                        {shopPhone ? <p>Tel: {shopPhone}</p> : null}
                        {shopTaxId ? <p>Reg / Tax: {shopTaxId}</p> : null}
                        {shopFacebookPage ? <p>{shopFacebookPage}</p> : null}
                      </div>
                      {shopKbzPayPhone || shopWavePayPhone ? (
                        <div className="mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 text-left text-[11px]">
                          <p className="font-semibold text-[var(--text-secondary)]">
                            {sp.previewWalletHeading}
                          </p>
                          {shopKbzPayPhone ? (
                            <p className="font-mono text-[var(--text-secondary)]">
                              KBZPay: {shopKbzPayPhone}
                              {shopKbzPayName ? ` (${shopKbzPayName})` : ""}
                            </p>
                          ) : null}
                          {shopWavePayPhone ? (
                            <p className="font-mono text-[var(--text-secondary)]">
                              WavePay: {shopWavePayPhone}
                              {shopWavePayName ? ` (${shopWavePayName})` : ""}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                      {shopReceiptFooterNote ? (
                        <p className="mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 text-[11px] italic text-[var(--text-muted)]">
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
                <CardTitle>{t.settings.personalPreferencesTitle}</CardTitle>
                <CardDescription>{t.settings.personalPreferencesDesc}</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canReadSettings ? (
                  <Button asChild variant="outline" size="sm" data-testid="open-design-system-link">
                    <Link href="/admin/design-system">{t.nav.designSystem}</Link>
                  </Button>
                ) : null}
                <span className="erp-surface-subtle inline-flex items-center rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  {isSaving ? t.settings.savingPreferences : t.settings.preferencesSaved}
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-nav-layout">{t.settings.navigationLayoutLabel}</Label>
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
                    <option value="DRAWER">{t.shell.layoutOptions.DRAWER}</option>
                    <option value="TOP_MENU">{t.shell.layoutOptions.TOP_MENU}</option>
                    <option value="TILES">{t.shell.layoutOptions.TILES}</option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-theme-mode">{t.settings.themeModeLabel}</Label>
                  <Select
                    id="pref-theme-mode"
                    data-testid="pref-theme-mode"
                    value={preferences.themeMode}
                    onChange={(e) =>
                      void updatePreferences({ themeMode: e.target.value as ThemePreference })
                    }
                  >
                    <option value="LIGHT">{t.shell.themeOptions.LIGHT}</option>
                    <option value="DARK">{t.shell.themeOptions.DARK}</option>
                    <option value="SYSTEM">
                      {t.shell.themeOptions.SYSTEM} ({systemTheme === "DARK" ? "Dark" : "Light"})
                    </option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-locale">{t.settings.languageLabel}</Label>
                  <Select
                    id="pref-locale"
                    data-testid="pref-locale"
                    value={preferences.locale}
                    onChange={(e) =>
                      void updatePreferences({ locale: e.target.value as AppLocale })
                    }
                  >
                    <option value="EN">English (EN)</option>
                    <option value="MY">မြန်မာ (MY)</option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-table-density">{t.settings.tableDensityLabel}</Label>
                  <Select
                    id="pref-table-density"
                    data-testid="pref-table-density"
                    value={preferences.tableDensity}
                    onChange={(e) =>
                      void updatePreferences({ tableDensity: e.target.value as TableDensity })
                    }
                  >
                    <option value="COMFORTABLE">{t.settings.densityOptions.COMFORTABLE}</option>
                    <option value="COMPACT">{t.settings.densityOptions.COMPACT}</option>
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pref-default-ws">{t.settings.defaultWorkspaceLabel}</Label>
                  <Select
                    id="pref-default-ws"
                    data-testid="pref-default-workspace"
                    value={preferences.defaultWorkspaceMode}
                    onChange={(e) =>
                      void updatePreferences({
                        defaultWorkspaceMode: e.target.value as WorkspaceMode,
                      })
                    }
                  >
                    <option value="LIVE">{t.settings.workspaceModeLive}</option>
                    <option value="UAT">{t.settings.workspaceModeUat}</option>
                    <option value="DEMO">{t.settings.workspaceModeDemo}</option>
                  </Select>
                </div>
              </div>

              <label
                htmlFor="pref-sidebar-collapsed"
                className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-secondary)]"
              >
                <Checkbox
                  id="pref-sidebar-collapsed"
                  checked={preferences.sidebarCollapsed}
                  onChange={(e) => void updatePreferences({ sidebarCollapsed: e.target.checked })}
                />
                {t.settings.sidebarCollapsedLabel}
              </label>
            </CardContent>
          </Card>

          {/* 2. Environment Workspaces & Demo Reset */}
          <Card id="settings-workspaces" data-testid="workspaces-card">
            <CardHeader>
              <CardTitle>{t.settings.workspacesTitle}</CardTitle>
              <CardDescription>{t.settings.workspacesDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <div className="grid gap-2.5 md:grid-cols-3">
                {(session?.memberships ?? [])
                  .filter((m) => m.status === "ACTIVE" && m.tenantStatus !== "SUSPENDED")
                  .map((membership) => {
                    const isCurrent = membership.tenantId === activeTenant?.id;
                    const badgeClass =
                      membership.workspaceMode === "DEMO"
                        ? "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                        : membership.workspaceMode === "UAT"
                          ? "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]"
                          : "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]";
                    return (
                      <div
                        key={membership.membershipId}
                        data-testid={`workspace-card-${membership.tenantSlug}`}
                        className={`flex flex-col justify-between rounded-[var(--radius-control)] border p-3 ${
                          isCurrent
                            ? "border-[var(--accent-primary)] bg-[var(--accent-soft-bg)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                            >
                              {localizeStatus(membership.workspaceMode)}
                            </span>
                            {membership.isOwner ? (
                              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                                Owner
                              </span>
                            ) : null}
                          </div>
                          <p className="text-sm font-semibold text-[var(--text-primary)]">
                            {membership.tenantName}
                          </p>
                          {membership.tenantNameSecondary ? (
                            <p className="font-myanmar text-xs text-[var(--text-secondary)]">
                              {membership.tenantNameSecondary}
                            </p>
                          ) : null}
                          <p className="font-mono text-[11px] text-[var(--text-muted)]">
                            {membership.tenantSlug} · {membership.defaultCurrency}
                          </p>
                        </div>
                        <div className="mt-2.5">
                          {isCurrent ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--status-success-fg)]">
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              {t.common.activeWorkspace}
                            </span>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              data-testid={`switch-workspace-${membership.tenantSlug}`}
                              disabled={switchingTenantId !== null}
                              onClick={() => void handleSwitchWorkspace(membership.tenantId)}
                            >
                              {switchingTenantId === membership.tenantId
                                ? "..."
                                : t.common.switchWorkspace}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <h3 className="mb-1.5 text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
                  {t.settings.resetSectionTitle}
                </h3>
                {activeTenant?.workspaceMode === "LIVE" ? (
                  <div
                    data-testid="live-workspace-reset-lock"
                    className="erp-surface-subtle flex items-center gap-2 rounded-[var(--radius-md)] p-2.5 text-xs text-[var(--text-secondary)] sm:text-sm"
                  >
                    <Lock
                      className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <span>{t.settings.liveResetBlockedNotice}</span>
                  </div>
                ) : canResetSandbox ? (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-control-web)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2.5">
                    <p className="text-xs text-[var(--status-warning-fg)] sm:text-sm">
                      {activeTenant?.workspaceMode === "UAT"
                        ? t.shell.banners.UAT
                        : t.shell.banners.DEMO}
                    </p>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      data-testid="open-reset-workspace-modal"
                      className="gap-1.5"
                      onClick={() => setResetDialogOpen(true)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {activeTenant?.workspaceMode === "UAT"
                          ? t.settings.resetUatTrigger
                          : t.settings.resetDemoTrigger}
                      </span>
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    Only workspace Owners with <code>settings.write</code> permission may reset
                    sandbox workspaces.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {!canReadSettings && !canReadRoles ? (
            <Alert>
              <AlertTitle>Tenant administration restricted</AlertTitle>
              <AlertDescription>{t.settings.tenantConfigRestrictedNote}</AlertDescription>
            </Alert>
          ) : null}

          {canReadSettings ? (
            <>
              <Card id="settings-fiscal">
                <CardHeader>
                  <CardTitle>Shop Fiscal &amp; Operational Policies</CardTitle>
                  <CardDescription>
                    Default currency and currency scale lock automatically once transactions exist;
                    quantity decimal scale can be adjusted anytime. Timezone:{" "}
                    {settingsQuery.data?.timezone ?? "Asia/Yangon"}.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {settingsQuery.isError ? (
                    <Alert variant="destructive">
                      <AlertTitle>Settings unavailable</AlertTitle>
                      <AlertDescription>{settingsQuery.error.message}</AlertDescription>
                    </Alert>
                  ) : (
                    <form method="post" onSubmit={handleSaveSettingsSubmit} className="space-y-3">
                      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
                        <div className="space-y-1.5">
                          <Label htmlFor="set-currency">Default Currency (ISO-4217)</Label>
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
                          <Label htmlFor="set-scale">Currency Decimal Scale (0–4)</Label>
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
                          <Label htmlFor="set-quantity-scale">Quantity Decimal Scale (0–4)</Label>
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
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="set-tax">Default Tax Rate (%)</Label>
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
                          <Label htmlFor="set-void-hours">Invoice Void Window (hours)</Label>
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
                        <Label htmlFor="set-footer">Receipt Footer Note (max 500 characters)</Label>
                        <Input
                          id="set-footer"
                          name="receiptFooterNote"
                          maxLength={500}
                          disabled={!canWriteSettings}
                          placeholder="Thank you for shopping with us."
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
                          className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-primary)]"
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
                          Allow negative inventory stock
                        </label>

                        <label
                          htmlFor="set-mgr-pin"
                          className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-primary)]"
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
                          Require manager approval for POS discount overrides
                        </label>
                      </div>

                      {canWriteSettings ? (
                        <Button type="submit" disabled={updateSettingsMutation.isPending}>
                          {updateSettingsMutation.isPending ? "Saving..." : "Save Settings"}
                        </Button>
                      ) : null}
                    </form>
                  )}
                </CardContent>
              </Card>

              <Card id="settings-sequences" variant="worklist">
                <CardHeader>
                  <CardTitle id="number-sequences-heading">Document Number Sequences</CardTitle>
                  <CardDescription>
                    Configure document prefixes, YEARLY vs. NONE reset policies, and strictly
                    non-decreasing next sequence counters.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper
                    headingId="number-sequences-heading"
                    className="erp-table-flush"
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th scope="col">Document Type</th>
                          <th scope="col">Scope / Branch</th>
                          <th scope="col">Prefix</th>
                          <th scope="col">Reset Policy</th>
                          <th scope="col">Current Period</th>
                          <th scope="col">Next Value</th>
                          {canWriteSettings ? <th scope="col">Actions</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {(sequencesQuery.data ?? []).length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {sequencesQuery.isLoading
                                ? "Loading number sequences..."
                                : "No number sequences initialized yet."}
                            </td>
                          </tr>
                        ) : (
                          (sequencesQuery.data ?? []).map((seq) => (
                            <tr key={seq.id}>
                              <td data-label="Document Type" className="font-medium">
                                {seq.entityType}
                              </td>
                              <td
                                data-label="Scope / Branch"
                                className="text-xs text-[var(--text-secondary)]"
                              >
                                {seq.branchId
                                  ? (branchById.get(seq.branchId) ?? seq.branchId)
                                  : "Tenant-wide"}
                              </td>
                              <td data-label="Prefix" className="font-mono text-xs">
                                {seq.prefix}
                              </td>
                              <td data-label="Reset Policy">{seq.resetPeriod}</td>
                              <td data-label="Current Period" className="font-mono text-xs">
                                {seq.currentPeriodKey}
                              </td>
                              <td data-label="Next Value" className="tabular-nums font-medium">
                                {seq.nextValue}
                              </td>
                              {canWriteSettings ? (
                                <td data-label="Actions">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setEditingSeq(seq);
                                      setSeqPrefix(seq.prefix);
                                      setSeqResetPeriod(seq.resetPeriod);
                                      setSeqNextValue(String(seq.nextValue));
                                    }}
                                  >
                                    Configure
                                  </Button>
                                </td>
                              ) : null}
                            </tr>
                          ))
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
                  <CardTitle id="roles-overview-heading">
                    Staff Roles &amp; Discount Limits
                  </CardTitle>
                  <CardDescription>
                    Inspect and customize staff roles, POS discount caps, and granted permissions.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-full space-y-1 sm:w-56">
                    <Label htmlFor="role-filter" className="sr-only">
                      Filter roles or permission codes
                    </Label>
                    <SearchInput
                      id="role-filter"
                      placeholder="Filter role or permission..."
                      value={roleSearch}
                      onChange={(e) => setRoleSearch(e.target.value)}
                      onClear={() => setRoleSearch("")}
                      clearLabel="Clear role filter"
                    />
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link href="/admin/users?tab=roles">{staffPerms.manageInUsersLink}</Link>
                  </Button>
                  {canWriteRoles ? (
                    <Button
                      type="button"
                      size="sm"
                      data-testid="settings-create-role-button"
                      onClick={() => setRoleDrawerState({ open: true, mode: "create", role: null })}
                      className="gap-1.5"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{staffPerms.createRoleButton}</span>
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {rolesQuery.isError ? (
                  <div className="p-4">
                    <Alert variant="destructive">
                      <AlertTitle>Roles unavailable</AlertTitle>
                      <AlertDescription>{rolesQuery.error.message}</AlertDescription>
                    </Alert>
                  </div>
                ) : (
                  <ResponsiveTableWrapper
                    headingId="roles-overview-heading"
                    className="erp-table-flush"
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th scope="col">Role</th>
                          <th scope="col">Type</th>
                          <th scope="col">Max Discount</th>
                          <th scope="col">Permissions</th>
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRoles.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {rolesQuery.isLoading
                                ? "Loading roles..."
                                : "No roles match your search."}
                            </td>
                          </tr>
                        ) : (
                          filteredRoles.map((role) => {
                            const ownerRole = isProtectedOwnerRole(role);
                            return (
                              <tr key={role.id}>
                                <td data-label="Role">
                                  <div className="font-medium">{role.name}</div>
                                  {role.description ? (
                                    <p className="text-xs text-[var(--text-muted)]">
                                      {role.description}
                                    </p>
                                  ) : null}
                                </td>
                                <td data-label="Type" className="text-xs">
                                  {role.isSystem ? "System" : "Custom"}
                                </td>
                                <td data-label="Max Discount" className="tabular-nums font-medium">
                                  {role.maxDiscountPercent}%
                                </td>
                                <td data-label="Permissions">
                                  <div className="flex flex-wrap gap-1">
                                    {role.permissionCodes.map((code) => (
                                      <span
                                        key={code}
                                        className="erp-surface-subtle rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                                      >
                                        {code}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td data-label="Actions">
                                  {ownerRole ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      aria-label={`${staffPerms.viewPermissions} for ${role.name}`}
                                      onClick={() =>
                                        setRoleDrawerState({ open: true, mode: "view", role })
                                      }
                                    >
                                      {staffPerms.viewPermissions}
                                    </Button>
                                  ) : (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      aria-label={`${
                                        canWriteRoles
                                          ? staffPerms.editPermissions
                                          : staffPerms.viewPermissions
                                      } for ${role.name}`}
                                      onClick={() =>
                                        setRoleDrawerState({
                                          open: true,
                                          mode: canWriteRoles ? "edit" : "view",
                                          role,
                                        })
                                      }
                                    >
                                      {canWriteRoles
                                        ? staffPerms.editPermissions
                                        : staffPerms.viewPermissions}
                                    </Button>
                                  )}
                                </td>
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
        title={`Configure ${editingSeq?.entityType ?? ""} Sequence`}
        description="Next sequence value can only increase or stay unchanged; lowering past issued counters is blocked server-side."
      >
        <form onSubmit={handleSequenceSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="seq-prefix">Prefix</Label>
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
              <Label htmlFor="seq-reset">Reset Policy</Label>
              <Select
                id="seq-reset"
                name="resetPeriod"
                value={seqResetPeriod}
                onChange={(e) => setSeqResetPeriod(e.target.value as "YEARLY" | "NONE")}
              >
                <option value="YEARLY">YEARLY</option>
                <option value="NONE">NONE</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seq-next">Next Value</Label>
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
              Cancel
            </Button>
            <Button type="submit" disabled={updateSequenceMutation.isPending}>
              {updateSequenceMutation.isPending ? "Saving..." : "Update Sequence"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {activeTenant && canResetSandbox ? (
        <DemoResetDialog
          open={resetDialogOpen}
          onClose={() => setResetDialogOpen(false)}
          workspaceMode={activeTenant.workspaceMode}
          onSuccess={(msg) => {
            setFeedbackError(null);
            setFeedbackSuccess(msg);
          }}
        />
      ) : null}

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
              ? `Created custom role "${saved.name}" (${saved.permissionCodes.length} permissions).`
              : `Updated permissions for role "${saved.name}".`;
          setFeedbackSuccess(msg);
          pushToast({ title: msg, variant: "success" });
        }}
      />
    </div>
  );
}
