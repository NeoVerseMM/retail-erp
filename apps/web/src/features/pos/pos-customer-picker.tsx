"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, UserCheck, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/erp-ui";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SearchInput } from "@/components/ui/search-input";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";

export type PosCustomerItem = components["schemas"]["CustomerItemDto"];

interface PosCustomerPickerProps {
  readonly selectedCustomerId: string;
  readonly selectedCustomer: PosCustomerItem | null;
  readonly initialCustomers: readonly PosCustomerItem[];
  readonly currency: string;
  readonly currencyScale: number;
  readonly disabled?: boolean;
  readonly onSelect: (customer: PosCustomerItem) => void;
}

export function PosCustomerPicker({
  selectedCustomerId,
  selectedCustomer,
  initialCustomers,
  currency,
  currencyScale,
  disabled = false,
  onSelect,
}: PosCustomerPickerProps) {
  const { t, formatBilingualName } = useI18n();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const trimmedSearch = search.trim();

  const searchQuery = useQuery({
    queryKey: ["pos-customer-search", trimmedSearch],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: {
          query: {
            page: 1,
            limit: 30,
            sortOrder: "asc",
            includeArchived: false,
            ...(trimmedSearch ? { search: trimmedSearch } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to search customers."));
      }
      return data.data;
    },
  });

  const walkInCustomer = useMemo(
    () =>
      initialCustomers.find((c) => c.isWalkIn) ??
      (searchQuery.data ?? []).find((c) => c.isWalkIn) ??
      null,
    [initialCustomers, searchQuery.data],
  );

  const listItems = useMemo(() => {
    const raw = searchQuery.data ?? (trimmedSearch ? [] : initialCustomers);
    if (!trimmedSearch && walkInCustomer) {
      const others = raw.filter((c) => c.id !== walkInCustomer.id);
      return [walkInCustomer, ...others];
    }
    return raw;
  }, [initialCustomers, searchQuery.data, trimmedSearch, walkInCustomer]);

  const activeName = selectedCustomer
    ? formatBilingualName(selectedCustomer.name, selectedCustomer.nameSecondary).primary
    : t.pos.customerSelector;
  const activeAr = selectedCustomer?.outstandingArBalance ?? "0";
  const hasOpenAr = (() => {
    try {
      return compareDecimal(activeAr, "0") > 0;
    } catch {
      return false;
    }
  })();

  function handleChoose(customer: PosCustomerItem): void {
    onSelect(customer);
    setOpen(false);
    setSearch("");
  }

  const compactTriggerLabel = selectedCustomer
    ? selectedCustomer.isWalkIn
      ? t.modules.pos.walkInBadge
      : activeName
    : t.pos.customerSelector;
  const triggerTooltip = selectedCustomer
    ? `${selectedCustomer.code} — ${activeName}`
    : t.pos.customerSelector;

  return (
    <>
      <button
        id="pos-customer"
        type="button"
        disabled={disabled}
        title={triggerTooltip}
        data-testid="pos-customer-picker-trigger"
        onClick={() => setOpen(true)}
        className="flex h-7 min-h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-0.5 text-left text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-surface-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <UserRound className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <span className="truncate font-medium">{compactTriggerLabel}</span>
          {hasOpenAr ? (
            <span className="shrink-0 rounded-[var(--radius-pill)] bg-[var(--status-warning-bg)] px-1.5 py-0 font-mono text-[10px] font-semibold text-[var(--status-warning-fg)] tabular-nums">
              {formatMessage(t.modules.pos.arBadge, {
                amount: formatMoneyDisplay(activeAr, currencyScale, currency),
              })}
            </span>
          ) : null}
        </span>
        <ChevronDown className="size-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
      </button>

      <ModalDialog
        open={open}
        onClose={() => {
          setOpen(false);
          setSearch("");
        }}
        title={t.modules.pos.selectCustomerTitle}
        description={t.modules.pos.selectCustomerDesc}
        maxWidthClassName="max-w-xl"
        testId="pos-customer-picker-modal"
      >
        <div className="space-y-3">
          <SearchInput
            id="pos-customer-search-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onClear={() => setSearch("")}
            placeholder={t.modules.pos.customerSearchPlaceholder}
            autoFocus
          />

          {walkInCustomer && trimmedSearch.length === 0 ? (
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {walkInCustomer.code} —{" "}
                  {formatBilingualName(walkInCustomer.name, walkInCustomer.nameSecondary).primary}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {t.modules.pos.walkInHelperText}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={selectedCustomerId === walkInCustomer.id ? "default" : "outline"}
                onClick={() => handleChoose(walkInCustomer)}
                className="shrink-0 gap-1"
              >
                <UserCheck className="size-3.5" aria-hidden="true" />
                <span>{t.modules.pos.walkInBadge}</span>
              </Button>
            </div>
          ) : null}

          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
            {searchQuery.isLoading && listItems.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                {t.modules.pos.searchingCustomers}
              </p>
            ) : searchQuery.isError ? (
              <p className="py-4 text-center text-xs text-[var(--status-danger-fg)]">
                {searchQuery.error.message}
              </p>
            ) : listItems.length === 0 ? (
              <EmptyState
                title={t.emptyStates.noRecords}
                description={t.modules.pos.customerEmptyDesc}
              />
            ) : (
              listItems.map((customer) => {
                const bilingual = formatBilingualName(customer.name, customer.nameSecondary);
                const isSelected = customer.id === selectedCustomerId;
                const openAr = customer.outstandingArBalance;
                const customerHasAr = (() => {
                  try {
                    return compareDecimal(openAr, "0") > 0;
                  } catch {
                    return false;
                  }
                })();

                return (
                  <button
                    key={customer.id}
                    type="button"
                    data-testid={`pos-customer-option-${customer.id}`}
                    onClick={() => handleChoose(customer)}
                    className={`flex w-full items-start justify-between gap-3 rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        <span className="font-mono text-[var(--text-secondary)]">
                          {customer.code}
                        </span>{" "}
                        — {bilingual.primary}
                      </p>
                      {bilingual.secondary ? (
                        <p className="font-myanmar truncate text-[11px] text-[var(--text-secondary)]">
                          {bilingual.secondary}
                        </p>
                      ) : null}
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                        {customer.phone ? (
                          <span className="font-mono">{customer.phone}</span>
                        ) : null}
                        {customer.creditDays > 0 ? (
                          <span>
                            {formatMessage(t.modules.pos.creditDaysCue, {
                              days: customer.creditDays,
                            })}
                          </span>
                        ) : null}
                        {customer.creditLimit ? (
                          <span className="font-mono tabular-nums">
                            {formatMessage(t.modules.pos.creditLimitCue, {
                              amount: formatMoneyDisplay(
                                customer.creditLimit,
                                currencyScale,
                                currency,
                              ),
                            })}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {customerHasAr ? (
                        <span className="inline-block rounded-[var(--radius-pill)] bg-[var(--status-warning-bg)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-warning-fg)] tabular-nums">
                          {formatMessage(t.modules.pos.arLabel, {
                            amount: formatMoneyDisplay(openAr, currencyScale, currency),
                          })}
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {t.modules.pos.noOpenAr}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex justify-end pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setOpen(false);
                setSearch("");
              }}
            >
              {t.common.close}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </>
  );
}
