"use client";

import { ArrowRight, Building2, Globe, LayoutGrid, Moon, Search, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";
import { getVisibleModules } from "./erp-navigation";

interface CommandItem {
  readonly id: string;
  readonly category: string;
  readonly label: string;
  readonly keywords: string;
  readonly icon: "module" | "layout" | "theme" | "locale" | "workspace";
  readonly run: () => void | Promise<void>;
}

interface CommandPaletteProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const { session, hasPermission, switchTenant } = useAuth();
  const { preferences, updatePreferences } = usePreferences();
  const { t } = useI18n();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const commands = useMemo<readonly CommandItem[]>(() => {
    const modules = getVisibleModules(hasPermission).map<CommandItem>((mod) => ({
      id: `mod-${mod.key}`,
      category: t.domains[mod.domain],
      label: t.nav[mod.key],
      keywords: `${mod.href} ${mod.key} ${t.nav[mod.key]} ${t.domains[mod.domain]}`,
      icon: "module",
      run: () => {
        router.push(mod.href);
        onClose();
      },
    }));

    const layoutItems: CommandItem[] = (["DRAWER", "TOP_MENU", "TILES"] as const).map((layout) => ({
      id: `layout-${layout}`,
      category: t.shell.layoutLabel,
      label: `${t.shell.layoutLabel}: ${t.shell.layoutOptions[layout]}`,
      keywords: `layout shell ${layout} ${t.shell.layoutOptions[layout]}`,
      icon: "layout",
      run: async () => {
        await updatePreferences({ navigationLayout: layout });
        onClose();
      },
    }));

    const themeItems: CommandItem[] = (["LIGHT", "DARK", "SYSTEM"] as const).map((themeMode) => ({
      id: `theme-${themeMode}`,
      category: t.shell.themeLabel,
      label: `${t.shell.themeLabel}: ${t.shell.themeOptions[themeMode]}`,
      keywords: `theme appearance ${themeMode} ${t.shell.themeOptions[themeMode]}`,
      icon: "theme",
      run: async () => {
        await updatePreferences({ themeMode });
        onClose();
      },
    }));

    const localeItems: CommandItem[] = [
      {
        id: "locale-EN",
        category: t.shell.localeLabel,
        label: "Language: English (EN)",
        keywords: "language locale english en",
        icon: "locale",
        run: async () => {
          await updatePreferences({ locale: "EN" });
          onClose();
        },
      },
      {
        id: "locale-MY",
        category: t.shell.localeLabel,
        label: "ဘာသာစကား: မြန်မာ (MY)",
        keywords: "language locale myanmar burmese my",
        icon: "locale",
        run: async () => {
          await updatePreferences({ locale: "MY" });
          onClose();
        },
      },
    ];

    const densityItems: CommandItem[] = (["COMFORTABLE", "COMPACT"] as const).map((density) => ({
      id: `density-${density}`,
      category: t.settings.tableDensityLabel,
      label: `${t.settings.tableDensityLabel}: ${t.settings.densityOptions[density]}`,
      keywords: `density table ${density}`,
      icon: "layout",
      run: async () => {
        await updatePreferences({ tableDensity: density });
        onClose();
      },
    }));

    const workspaceItems: CommandItem[] = (session?.memberships ?? [])
      .filter((m) => m.status === "ACTIVE" && m.tenantStatus !== "SUSPENDED")
      .map((m) => ({
        id: `ws-${m.tenantId}`,
        category: t.shell.workspaceSwitcherLabel,
        label: `${t.shell.workspaceSwitcherLabel}: ${m.tenantName} (${m.workspaceMode})`,
        keywords: `workspace switch tenant ${m.tenantSlug} ${m.tenantName} ${m.workspaceMode}`,
        icon: "workspace",
        run: async () => {
          if (m.tenantId !== session?.tenant?.id) {
            await switchTenant(m.tenantId);
          }
          onClose();
        },
      }));

    return [
      ...modules,
      ...workspaceItems,
      ...layoutItems,
      ...themeItems,
      ...localeItems,
      ...densityItems,
    ];
  }, [
    hasPermission,
    onClose,
    router,
    session?.memberships,
    session?.tenant?.id,
    switchTenant,
    t,
    updatePreferences,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return commands;
    }
    return commands.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q),
    );
  }, [commands, query]);

  const boundedActiveIndex = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  function handleDialogClose(): void {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    setQuery("");
    setActiveIndex(0);
    if (open) {
      onClose();
    }
  }

  function renderIcon(icon: CommandItem["icon"]) {
    switch (icon) {
      case "layout":
        return <LayoutGrid className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
      case "theme":
        return preferences.themeMode === "DARK" ? (
          <Moon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
        ) : (
          <Sun className="h-4 w-4 text-slate-500 dark:text-slate-400" />
        );
      case "locale":
        return <Globe className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
      case "workspace":
        return <Building2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
      default:
        return <ArrowRight className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      data-testid="command-palette-dialog"
      className="max-w-xl"
    >
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <h2 id={headingId} className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.shell.commandPaletteTitle}
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => dialogRef.current?.close("cancel")}
          >
            {t.common.close}
          </Button>
        </div>

        <Input
          autoFocus
          data-testid="command-palette-input"
          aria-label={t.shell.commandPaletteTitle}
          placeholder={t.shell.commandPalettePlaceholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((prev) =>
                filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
              );
            } else if (e.key === "Enter") {
              const target = filtered[boundedActiveIndex];
              if (target) {
                e.preventDefault();
                void target.run();
              }
            }
          }}
        />

        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
          {filtered.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500 dark:text-slate-400">
              {t.shell.commandPaletteEmpty}
            </p>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === boundedActiveIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`command-item-${item.id}`}
                  onClick={() => void item.run()}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm transition-colors ${
                    isSelected
                      ? "bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-slate-50"
                      : "bg-transparent text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {renderIcon(item.icon)}
                    <span className="font-medium">{item.label}</span>
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {item.category}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">{t.shell.commandPaletteHint}</p>
      </div>
    </dialog>
  );
}
