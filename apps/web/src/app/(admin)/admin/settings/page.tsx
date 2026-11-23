"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, RotateCcw, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/erp-ui";
import { DemoResetDialog } from "@/components/erp-shell/demo-reset-dialog";
import { ResponsiveTableWrapper, SELECT_FIELD_CLASSNAME } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.domains.admin}
        title={t.pages.settings.title}
        subtitle={t.pages.settings.subtitle}
      />

      <div
        role="region"
        aria-label="Settings sections"
        className="flex flex-wrap items-center gap-2"
      >
        <a
          href="#settings-shop-profile"
          data-erp-control="true"
          className="inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {sp.jumpLabel}
        </a>
        <a
          href="#settings-preferences"
          data-erp-control="true"
          className="inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {t.settings.personalPreferencesTitle}
        </a>
        <a
          href="#settings-workspaces"
          data-erp-control="true"
          className="inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {t.settings.workspacesTitle}
        </a>
        {canReadSettings ? (
          <>
            <a
              href="#settings-fiscal"
              data-erp-control="true"
              className="inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Fiscal &amp; Operational
            </a>
            <a
              href="#settings-sequences"
              data-erp-control="true"
              className="inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Number Sequences
            </a>
          </>
        ) : null}
        {canReadRoles ? (
          <a
            href="#settings-roles"
            data-erp-control="true"
            className="inline-flex items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Staff Roles
          </a>
        ) : null}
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

      {/* 0. Current Shop Profile & Receipt Branding */}
      <Card id="settings-shop-profile" data-testid="shop-profile-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Store className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            <span>{sp.cardTitle}</span>
          </CardTitle>
          <CardDescription>{sp.cardDesc}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {!canWriteSettings ? (
            <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              {sp.readOnlyHint}
            </p>
          ) : null}

          {shopProfileQuery.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Shop profile unavailable</AlertTitle>
              <AlertDescription>{shopProfileQuery.error.message}</AlertDescription>
            </Alert>
          ) : (
            <div className="grid gap-6 xl:grid-cols-12 xl:items-start">
              <form
                data-testid="shop-profile-form"
                onSubmit={handleSaveShopProfileSubmit}
                className="space-y-5 xl:col-span-8"
              >
                <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <legend className="px-1 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
                    {sp.identityGroupTitle}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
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
                    <div className="space-y-1.5">
                      <Label htmlFor="shop-timezone">{sp.timezoneLabel}</Label>
                      <select
                        id="shop-timezone"
                        name="timezone"
                        disabled={!canWriteSettings}
                        className={SELECT_FIELD_CLASSNAME}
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
                      </select>
                    </div>
                  </div>
                </fieldset>

                <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <legend className="px-1 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
                    {sp.contactGroupTitle}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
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

                <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <legend className="px-1 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
                    {sp.walletsGroupTitle}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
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

                <fieldset className="space-y-3 rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <legend className="px-1 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
                    {sp.receiptNotesGroupTitle}
                  </legend>
                  <div className="grid gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="shop-receipt-header">{sp.receiptHeaderNoteLabel}</Label>
                      <Input
                        id="shop-receipt-header"
                        name="receiptHeaderNote"
                        maxLength={240}
                        disabled={!canWriteSettings}
                        value={shopReceiptHeaderNote}
                        onChange={(e) =>
                          setShopDraft((prev) => ({ ...prev, receiptHeaderNote: e.target.value }))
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
                          setShopDraft((prev) => ({ ...prev, receiptFooterNote: e.target.value }))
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
                className="rounded-xl border border-slate-300 bg-slate-50 p-4 text-xs shadow-xs xl:col-span-4 dark:border-slate-700 dark:bg-slate-900"
              >
                <p className="mb-3 font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {sp.previewTitle}
                </p>
                <div className="space-y-2 rounded-lg border border-dashed border-slate-300 bg-white p-3.5 text-center text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    {shopName || "Duwun Star"}
                  </p>
                  {shopNameSecondary ? (
                    <p className="font-myanmar text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {shopNameSecondary}
                    </p>
                  ) : null}
                  {shopTagline.trim() &&
                  !areEquivalentBilingualLabels(shopTagline, shopNameSecondary) ? (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">{shopTagline}</p>
                  ) : null}
                  {shopReceiptHeaderNote ? (
                    <p className="rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {shopReceiptHeaderNote}
                    </p>
                  ) : null}
                  <div className="space-y-0.5 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
                    {shopAddress ? <p>{shopAddress}</p> : null}
                    {shopPhone ? <p>Tel: {shopPhone}</p> : null}
                    {shopTaxId ? <p>Reg / Tax: {shopTaxId}</p> : null}
                    {shopFacebookPage ? <p>{shopFacebookPage}</p> : null}
                  </div>
                  {shopKbzPayPhone || shopWavePayPhone ? (
                    <div className="mt-2 border-t border-slate-200 pt-2 text-left text-[11px] dark:border-slate-800">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        {sp.previewWalletHeading}
                      </p>
                      {shopKbzPayPhone ? (
                        <p className="font-mono text-slate-600 dark:text-slate-300">
                          KBZPay: {shopKbzPayPhone}
                          {shopKbzPayName ? ` (${shopKbzPayName})` : ""}
                        </p>
                      ) : null}
                      {shopWavePayPhone ? (
                        <p className="font-mono text-slate-600 dark:text-slate-300">
                          WavePay: {shopWavePayPhone}
                          {shopWavePayName ? ` (${shopWavePayName})` : ""}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  {shopReceiptFooterNote ? (
                    <p className="mt-2 border-t border-slate-200 pt-2 text-[11px] italic text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            {isSaving ? t.settings.savingPreferences : t.settings.preferencesSaved}
          </span>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <Label htmlFor="pref-nav-layout">{t.settings.navigationLayoutLabel}</Label>
              <select
                id="pref-nav-layout"
                data-testid="pref-navigation-layout"
                className={SELECT_FIELD_CLASSNAME}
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
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pref-theme-mode">{t.settings.themeModeLabel}</Label>
              <select
                id="pref-theme-mode"
                data-testid="pref-theme-mode"
                className={SELECT_FIELD_CLASSNAME}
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
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pref-locale">{t.settings.languageLabel}</Label>
              <select
                id="pref-locale"
                data-testid="pref-locale"
                className={SELECT_FIELD_CLASSNAME}
                value={preferences.locale}
                onChange={(e) => void updatePreferences({ locale: e.target.value as AppLocale })}
              >
                <option value="EN">English (EN)</option>
                <option value="MY">မြန်မာ (MY)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pref-table-density">{t.settings.tableDensityLabel}</Label>
              <select
                id="pref-table-density"
                data-testid="pref-table-density"
                className={SELECT_FIELD_CLASSNAME}
                value={preferences.tableDensity}
                onChange={(e) =>
                  void updatePreferences({ tableDensity: e.target.value as TableDensity })
                }
              >
                <option value="COMFORTABLE">{t.settings.densityOptions.COMFORTABLE}</option>
                <option value="COMPACT">{t.settings.densityOptions.COMPACT}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pref-default-ws">{t.settings.defaultWorkspaceLabel}</Label>
              <select
                id="pref-default-ws"
                data-testid="pref-default-workspace"
                className={SELECT_FIELD_CLASSNAME}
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
              </select>
            </div>
          </div>

          <label
            htmlFor="pref-sidebar-collapsed"
            className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"
          >
            <input
              id="pref-sidebar-collapsed"
              type="checkbox"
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
        <CardContent className="space-y-5">
          <div className="grid gap-3 md:grid-cols-3">
            {(session?.memberships ?? [])
              .filter((m) => m.status === "ACTIVE" && m.tenantStatus !== "SUSPENDED")
              .map((membership) => {
                const isCurrent = membership.tenantId === activeTenant?.id;
                const badgeClass =
                  membership.workspaceMode === "DEMO"
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200"
                    : membership.workspaceMode === "UAT"
                      ? "bg-indigo-100 text-indigo-900 dark:bg-indigo-900/50 dark:text-indigo-200"
                      : "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200";
                return (
                  <div
                    key={membership.membershipId}
                    data-testid={`workspace-card-${membership.tenantSlug}`}
                    className={`flex flex-col justify-between rounded-lg border p-4 ${
                      isCurrent
                        ? "border-slate-900 bg-slate-50/70 dark:border-sky-400 dark:bg-slate-800/60"
                        : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${badgeClass}`}>
                          {localizeStatus(membership.workspaceMode)}
                        </span>
                        {membership.isOwner ? (
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            Owner
                          </span>
                        ) : null}
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-slate-50">
                        {membership.tenantName}
                      </p>
                      {membership.tenantNameSecondary ? (
                        <p className="font-myanmar text-xs text-slate-600 dark:text-slate-300">
                          {membership.tenantNameSecondary}
                        </p>
                      ) : null}
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {membership.tenantSlug} · {membership.defaultCurrency}
                      </p>
                    </div>
                    <div className="mt-4">
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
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

          <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
            <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.resetSectionTitle}
            </h3>
            {activeTenant?.workspaceMode === "LIVE" ? (
              <div
                data-testid="live-workspace-reset-lock"
                className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
              >
                <Lock
                  className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <span>{t.settings.liveResetBlockedNotice}</span>
              </div>
            ) : canResetSandbox ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50/70 p-3 dark:border-amber-700/70 dark:bg-amber-950/40">
                <p className="text-sm text-amber-950 dark:text-amber-100">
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
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Only workspace Owners with <code>settings.write</code> permission may reset sandbox
                workspaces.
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
                <form method="post" onSubmit={handleSaveSettingsSubmit} className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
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
                          setSettingsDraft((prev) => ({ ...prev, currencyCode: e.target.value }))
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
                          setSettingsDraft((prev) => ({ ...prev, currencyScale: e.target.value }))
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
                          setSettingsDraft((prev) => ({ ...prev, quantityScale: e.target.value }))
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
                          setSettingsDraft((prev) => ({ ...prev, defaultTaxRate: e.target.value }))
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
                          setSettingsDraft((prev) => ({ ...prev, voidWindowHours: e.target.value }))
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
                      className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200"
                    >
                      <input
                        id="set-neg-stock"
                        type="checkbox"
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
                      className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200"
                    >
                      <input
                        id="set-mgr-pin"
                        type="checkbox"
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

          <Card id="settings-sequences">
            <CardHeader>
              <CardTitle id="number-sequences-heading">Document Number Sequences</CardTitle>
              <CardDescription>
                Configure document prefixes, YEARLY vs. NONE reset policies, and strictly
                non-decreasing next sequence counters.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveTableWrapper headingId="number-sequences-heading">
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
                          className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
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
                            className="text-xs text-slate-600 dark:text-slate-300"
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
        <Card id="settings-roles">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle id="roles-overview-heading">Staff Roles &amp; Discount Limits</CardTitle>
              <CardDescription>
                Inspect and customize staff roles, POS discount caps, and granted permissions.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-full space-y-1 sm:w-56">
                <Label htmlFor="role-filter" className="sr-only">
                  Filter roles or permission codes
                </Label>
                <Input
                  id="role-filter"
                  placeholder="Filter role or permission..."
                  value={roleSearch}
                  onChange={(e) => setRoleSearch(e.target.value)}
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
          <CardContent>
            {rolesQuery.isError ? (
              <Alert variant="destructive">
                <AlertTitle>Roles unavailable</AlertTitle>
                <AlertDescription>{rolesQuery.error.message}</AlertDescription>
              </Alert>
            ) : (
              <ResponsiveTableWrapper headingId="roles-overview-heading">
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
                          className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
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
                                <p className="text-xs text-slate-500 dark:text-slate-400">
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
                                    className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200"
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

      <ModalDialog
        open={Boolean(editingSeq)}
        onClose={() => setEditingSeq(null)}
        title={`Configure ${editingSeq?.entityType ?? ""} Sequence`}
        description="Next sequence value can only increase or stay unchanged; lowering past issued counters is blocked server-side."
      >
        <form onSubmit={handleSequenceSubmit} className="space-y-4">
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
            <div className="space-y-1.5">
              <Label htmlFor="seq-reset">Reset Policy</Label>
              <select
                id="seq-reset"
                name="resetPeriod"
                className={SELECT_FIELD_CLASSNAME}
                value={seqResetPeriod}
                onChange={(e) => setSeqResetPeriod(e.target.value as "YEARLY" | "NONE")}
              >
                <option value="YEARLY">YEARLY</option>
                <option value="NONE">NONE</option>
              </select>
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
