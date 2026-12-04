"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@retail-erp/api-client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CustomerItem = components["schemas"]["CustomerItemDto"];

type CustomerFormPageProps =
  { readonly mode: "create" } | { readonly mode: "edit"; readonly customerId: string };

export function CustomerFormPage(props: CustomerFormPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("customers.read");
  const canWrite = hasPermission("customers.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";

  const isEdit = props.mode === "edit";
  const customerId = isEdit ? props.customerId : null;

  const listReturnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/customers");
  const rawListReturnTo = listReturnTo === "/admin/customers" ? null : listReturnTo;
  const detailHref = customerId
    ? appendReturnTo(`/admin/customers/${customerId}`, rawListReturnTo)
    : listReturnTo;
  const cancelHref = isEdit ? detailHref : listReturnTo;

  const customerQuery = useQuery({
    queryKey: ["customer-detail", customerId],
    enabled: Boolean(customerId) && canRead && canWrite,
    retry: false,
    queryFn: async (): Promise<CustomerItem | null> => {
      const { data, error, response } = await apiClient.GET("/api/v1/customers/{id}", {
        params: { path: { id: customerId! } },
      });
      if (response.status === 404) {
        return null;
      }
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
      }
      return data;
    },
  });

  if (!canRead || !canWrite) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={isEdit ? t("detailNav.editCustomer") : t("actions.newCustomer")}
          backHref={cancelHref}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: isEdit ? t("detailNav.editCustomer") : t("actions.newCustomer") },
          ]}
        />
        <PermissionDeniedAlert
          permission={!canRead ? "customers.read" : "customers.write"}
          title={t("detailNav.unauthorizedTitle")}
        />
      </div>
    );
  }

  if (isEdit && customerQuery.isLoading) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.editCustomer")}
          backHref={detailHref}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.customerDetails"), href: detailHref },
            { label: t("detailNav.editCustomer") },
          ]}
        />
        <TableSkeleton rows={5} columns={2} label={t("detailNav.loadingRecord")} />
      </div>
    );
  }

  if (isEdit && customerQuery.isError) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.editCustomer")}
          backHref={detailHref}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.customerDetails"), href: detailHref },
            { label: t("detailNav.editCustomer") },
          ]}
        />
        <Alert variant="destructive">
          <AlertTitle>{t("customers.actionErrorTitle")}</AlertTitle>
          <AlertDescription>{customerQuery.error.message}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => customerQuery.refetch()}>
            {t("actions.retry")}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const existingCustomer = isEdit ? (customerQuery.data ?? null) : null;

  if (isEdit && !existingCustomer) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.notFoundTitle")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.notFoundTitle") },
          ]}
        />
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm">
              <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (existingCustomer?.isWalkIn) {
    const walkInLabel = formatBilingualName(
      existingCustomer.name,
      existingCustomer.nameSecondary,
    ).primary;
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("detailNav.editCustomer")}
          backHref={detailHref}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: walkInLabel, href: detailHref },
            { label: t("detailNav.editCustomer") },
          ]}
        />
        <EmptyState
          title={t("detailNav.unauthorizedTitle")}
          description={t("detailNav.unauthorizedDescription")}
          secondaryAction={
            <Button asChild size="sm">
              <Link href={detailHref}>{t("actions.back")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const customerPrimaryName = existingCustomer
    ? formatBilingualName(existingCustomer.name, existingCustomer.nameSecondary).primary
    : null;

  return (
    <div
      className="space-y-3"
      data-testid={isEdit ? "customer-edit-form-page" : "customer-create-form-page"}
    >
      <PageHeader
        compact
        eyebrow={t("domains.crm")}
        title={isEdit ? t("detailNav.editCustomer") : t("actions.newCustomer")}
        subtitle={
          existingCustomer
            ? `${existingCustomer.code} — ${customerPrimaryName}`
            : t("customers.createDrawerDesc")
        }
        badge={
          existingCustomer ? (
            <StatusBadge size="md" status={existingCustomer.isActive ? "ACTIVE" : "ARCHIVED"} />
          ) : undefined
        }
        backHref={cancelHref}
        backLabel={isEdit ? t("actions.back") : t("detailNav.backToList")}
        breadcrumbs={
          existingCustomer
            ? [
                { label: t("nav.customers"), href: listReturnTo },
                { label: customerPrimaryName ?? existingCustomer.code, href: detailHref },
                { label: t("detailNav.editCustomer") },
              ]
            : [
                { label: t("nav.customers"), href: listReturnTo },
                { label: t("actions.newCustomer") },
              ]
        }
      />

      <CustomerFormBody
        key={existingCustomer?.id ?? "new-customer"}
        existingCustomer={existingCustomer}
        currency={currency}
        cancelHref={cancelHref}
        onCreated={(created) => {
          const message = t("customers.createdToast", {
            code: created.code,
            name: created.name,
          });
          pushToast({ title: message, variant: "success" });
          void queryClient.invalidateQueries({ queryKey: ["customers"] });
          void queryClient.invalidateQueries({ queryKey: ["customers-pos"] });
          router.push(listReturnTo);
        }}
        onUpdated={(updated) => {
          const message = `${updated.code} — ${updated.name}`;
          pushToast({ title: message, variant: "success" });
          void queryClient.invalidateQueries({ queryKey: ["customers"] });
          void queryClient.invalidateQueries({ queryKey: ["customers-pos"] });
          void queryClient.invalidateQueries({ queryKey: ["customer-detail", updated.id] });
          router.push(detailHref);
        }}
      />
    </div>
  );
}

interface CustomerFormBodyProps {
  readonly existingCustomer: CustomerItem | null;
  readonly currency: string;
  readonly cancelHref: string;
  readonly onCreated: (customer: CustomerItem) => void;
  readonly onUpdated: (customer: CustomerItem) => void;
}

function CustomerFormBody({
  existingCustomer,
  currency,
  cancelHref,
  onCreated,
  onUpdated,
}: CustomerFormBodyProps) {
  const { t } = useI18n();
  const isEdit = Boolean(existingCustomer);

  const [code, setCode] = useState(existingCustomer?.code ?? "");
  const [name, setName] = useState(existingCustomer?.name ?? "");
  const [nameSecondary, setNameSecondary] = useState(existingCustomer?.nameSecondary ?? "");
  const [phone, setPhone] = useState(existingCustomer?.phone ?? "");
  const [email, setEmail] = useState(existingCustomer?.email ?? "");
  const [address, setAddress] = useState(existingCustomer?.address ?? "");
  const [creditLimit, setCreditLimit] = useState(existingCustomer?.creditLimit ?? "");
  const [creditDays, setCreditDays] = useState(String(existingCustomer?.creditDays ?? 0));
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedCreditDays = creditDays.trim() ? Number.parseInt(creditDays.trim(), 10) : 0;
      const safeCreditDays =
        Number.isFinite(parsedCreditDays) && parsedCreditDays >= 0 ? parsedCreditDays : 0;

      if (existingCustomer) {
        const { data, error } = await apiClient.PATCH("/api/v1/customers/{id}", {
          params: { path: { id: existingCustomer.id } },
          body: {
            name: name.trim(),
            nameSecondary: nameSecondary.trim() || null,
            phone: phone.trim() || null,
            email: email.trim() || null,
            address: address.trim() || null,
            creditLimit: creditLimit.trim() ? creditLimit.trim() : null,
            creditDays: safeCreditDays,
          },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, t("customers.updateError")));
        }
        return data;
      }

      const { data, error } = await apiClient.POST("/api/v1/customers", {
        body: {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          nameSecondary: nameSecondary.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          creditLimit: creditLimit.trim() ? creditLimit.trim() : null,
          creditDays: safeCreditDays,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("customers.createError")));
      }
      return data;
    },
    onSuccess: (saved) => {
      setFeedbackError(null);
      if (existingCustomer) {
        onUpdated(saved);
      } else {
        onCreated(saved);
      }
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof Error
          ? err.message
          : t(existingCustomer ? "customers.updateError" : "customers.createError"),
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    if ((!isEdit && !code.trim()) || !name.trim()) {
      setFeedbackError(t("customers.codeNameRequired"));
      return;
    }
    saveMutation.mutate();
  }

  return (
    <Card variant="form" className="max-w-3xl">
      <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
        <CardTitle>{isEdit ? t("detailNav.editCustomer") : t("actions.createCustomer")}</CardTitle>
        <CardDescription>{t("customers.createDrawerDesc")}</CardDescription>
      </CardHeader>
      <CardContent className="pt-4">
        <form
          id={isEdit ? "customer-detail-edit-form" : "customers-create-form"}
          onSubmit={handleSubmit}
          className="space-y-4"
        >
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("customers.formErrorTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            {isEdit ? (
              <div className="space-y-1.5">
                <Label htmlFor="edit-cust-code">{t("customers.codeLabel")}</Label>
                <Input id="edit-cust-code" value={code} disabled className="font-mono" />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="cust-code">{t("customers.codeLabel")}</Label>
                <Input
                  id="cust-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder={t("customers.codePlaceholder")}
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-cust-name" : "cust-name"}>
                {t("customers.nameLabel")}
              </Label>
              <Input
                id={isEdit ? "edit-cust-name" : "cust-name"}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("customers.namePlaceholder")}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-cust-name-secondary" : "cust-name-secondary"}>
                {t("common.secondaryNameLabel")}
              </Label>
              <Input
                id={isEdit ? "edit-cust-name-secondary" : "cust-name-secondary"}
                value={nameSecondary}
                onChange={(event) => setNameSecondary(event.target.value)}
                placeholder={t("common.secondaryNamePlaceholder")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-cust-phone" : "cust-phone"}>
                {t("customers.phoneLabel")}
              </Label>
              <Input
                id={isEdit ? "edit-cust-phone" : "cust-phone"}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder={t("customers.phonePlaceholder")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-cust-email" : "cust-email"}>
                {t("common.emailOptional")}
              </Label>
              <Input
                id={isEdit ? "edit-cust-email" : "cust-email"}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t("customers.emailPlaceholder")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-cust-limit" : "cust-limit"}>
                {t("customers.creditLimitLabel", { currency })}
              </Label>
              <Input
                id={isEdit ? "edit-cust-limit" : "cust-limit"}
                inputMode="decimal"
                value={creditLimit}
                onChange={(event) => setCreditLimit(event.target.value)}
                placeholder={t("customers.creditLimitPlaceholder")}
                className="font-sans tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-cust-days" : "cust-credit-days"}>
                {t("customers.creditDaysLabel")}
              </Label>
              <Input
                id={isEdit ? "edit-cust-days" : "cust-credit-days"}
                type="number"
                inputMode="numeric"
                min={0}
                max={3650}
                value={creditDays}
                onChange={(event) => setCreditDays(event.target.value)}
                placeholder={t("customers.creditDaysPlaceholder")}
                className="font-sans tabular-nums"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={isEdit ? "edit-cust-address" : "cust-address"}>
                {t("common.addressOptional")}
              </Label>
              <Input
                id={isEdit ? "edit-cust-address" : "cust-address"}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder={t("customers.addressPlaceholder")}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
            <Button asChild variant="outline" size="sm">
              <Link href={cancelHref}>{t("common.cancel")}</Link>
            </Button>
            <Button type="submit" size="sm" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? isEdit
                  ? t("actions.saving")
                  : t("actions.creating")
                : isEdit
                  ? t("actions.saveChanges")
                  : t("actions.createCustomer")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
