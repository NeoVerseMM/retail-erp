"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { DetailField, DetailSummaryGrid, PageHeader, StatusBadge } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import {
  ApiHttpError,
  buildPurchasesListHref,
  isApiForbidden,
  isApiNotFound,
  PurchasesRecordStateFrame,
} from "./purchases-page-states";

type SupplierItemDto = components["schemas"]["SupplierItemDto"];

export type SupplierFormPageProps =
  | { readonly mode: "create"; readonly supplierId?: undefined }
  | { readonly mode: "edit"; readonly supplierId: string };

export function SupplierFormPage(props: SupplierFormPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { t } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("purchases.read");
  const canWrite = hasPermission("purchases.write");
  const isEdit = props.mode === "edit";
  const supplierId = props.mode === "edit" ? props.supplierId : undefined;

  const suppliersListHref = buildPurchasesListHref({ tab: "suppliers" });
  const defaultBackHref = isEdit ? `/admin/purchases/suppliers/${supplierId}` : suppliersListHref;
  const returnToHref = resolveSafeReturnTo(searchParams.get("returnTo"), defaultBackHref);

  const supplierQuery = useQuery({
    queryKey: ["supplier-detail", supplierId],
    enabled: isEdit && Boolean(supplierId) && canRead && canWrite,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/suppliers/{id}", {
        params: { path: { id: supplierId! } },
      });
      if (error || !data) {
        throw new ApiHttpError(
          extractApiErrorMessage(error, t("errors.loadSuppliers")),
          response.status,
        );
      }
      return data;
    },
  });

  const baseBreadcrumbs = [
    { label: t("pages.purchases.title"), href: "/admin/purchases" },
    { label: t("purchases.tabSuppliers"), href: suppliersListHref },
  ];

  if (!canWrite || (isEdit && !canRead)) {
    return (
      <PurchasesRecordStateFrame
        title={isEdit ? t("detailNav.editSupplier") : t("purchases.createSupplierTitle")}
        backHref={returnToHref}
        backLabel={isEdit ? t("actions.back") : t("detailNav.backToList")}
        breadcrumbs={[
          ...baseBreadcrumbs,
          { label: isEdit ? t("detailNav.editSupplier") : t("purchases.newSupplierButton") },
        ]}
        kind="unauthorized"
        permission={!canWrite ? "purchases.write" : "purchases.read"}
        testId={isEdit ? "supplier-edit-page" : "supplier-create-page"}
      />
    );
  }

  if (isEdit) {
    if (supplierQuery.isLoading) {
      return (
        <PurchasesRecordStateFrame
          title={t("detailNav.editSupplier")}
          backHref={returnToHref}
          backLabel={t("actions.back")}
          breadcrumbs={[
            ...baseBreadcrumbs,
            { label: t("detailNav.supplierDetails"), href: defaultBackHref },
            { label: t("actions.edit") },
          ]}
          kind="loading"
          testId="supplier-edit-page"
        />
      );
    }

    if (supplierQuery.isError) {
      return (
        <PurchasesRecordStateFrame
          title={t("detailNav.editSupplier")}
          backHref={returnToHref}
          backLabel={t("actions.back")}
          breadcrumbs={[
            ...baseBreadcrumbs,
            { label: t("detailNav.supplierDetails"), href: defaultBackHref },
            { label: t("actions.edit") },
          ]}
          kind={
            isApiNotFound(supplierQuery.error)
              ? "not-found"
              : isApiForbidden(supplierQuery.error)
                ? "unauthorized"
                : "error"
          }
          errorMessage={supplierQuery.error.message}
          onRetry={() => void supplierQuery.refetch()}
          testId="supplier-edit-page"
        />
      );
    }

    if (!supplierQuery.data) {
      return (
        <PurchasesRecordStateFrame
          title={t("detailNav.editSupplier")}
          backHref={returnToHref}
          backLabel={t("actions.back")}
          breadcrumbs={[...baseBreadcrumbs, { label: t("actions.edit") }]}
          kind="not-found"
          testId="supplier-edit-page"
        />
      );
    }

    const supplier = supplierQuery.data;
    return (
      <SupplierFormFields
        key={`${supplier.id}:${supplier.updatedAt}`}
        mode="edit"
        supplier={supplier}
        returnToHref={returnToHref}
        suppliersListHref={suppliersListHref}
        onSaved={(updated) => {
          const message = `${updated.code} — ${updated.name}`;
          pushToast({ title: message, variant: "success" });
          void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
          void queryClient.invalidateQueries({ queryKey: ["supplier-detail", updated.id] });
          void queryClient.invalidateQueries({ queryKey: ["purchases"] });
          router.push(returnToHref);
        }}
      />
    );
  }

  return (
    <SupplierFormFields
      mode="create"
      returnToHref={returnToHref}
      suppliersListHref={suppliersListHref}
      onSaved={(created) => {
        const message = t("purchases.toasts.supplierCreated", {
          code: created.code,
          name: created.name,
        });
        pushToast({ title: message, variant: "success" });
        void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
        router.push(returnToHref);
      }}
    />
  );
}

interface SupplierFormFieldsProps {
  readonly mode: "create" | "edit";
  readonly supplier?: SupplierItemDto;
  readonly returnToHref: string;
  readonly suppliersListHref: string;
  readonly onSaved: (supplier: SupplierItemDto) => void;
}

function SupplierFormFields({
  mode,
  supplier,
  returnToHref,
  suppliersListHref,
  onSaved,
}: SupplierFormFieldsProps) {
  const { t } = useI18n();
  const isEdit = mode === "edit" && Boolean(supplier);

  const [code, setCode] = useState(supplier?.code ?? "");
  const [name, setName] = useState(supplier?.name ?? "");
  const [nameSecondary, setNameSecondary] = useState(supplier?.nameSecondary ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [email, setEmail] = useState(supplier?.email ?? "");
  const [termsDays, setTermsDays] = useState(supplier ? String(supplier.paymentTermsDays) : "14");
  const [address, setAddress] = useState(supplier?.address ?? "");
  const [formError, setFormError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedTerms = termsDays.trim() ? Number.parseInt(termsDays.trim(), 10) : 0;
      const safeTerms = Number.isFinite(parsedTerms) && parsedTerms >= 0 ? parsedTerms : 0;

      if (isEdit && supplier) {
        const { data, error } = await apiClient.PATCH("/api/v1/suppliers/{id}", {
          params: { path: { id: supplier.id } },
          body: {
            name: name.trim(),
            nameSecondary: nameSecondary.trim() || null,
            phone: phone.trim() || null,
            email: email.trim() || null,
            address: address.trim() || null,
            paymentTermsDays: safeTerms,
          },
        });
        if (error || !data) {
          throw new Error(
            extractApiErrorMessage(error, t("purchases.errors.updateSupplierProduct")),
          );
        }
        return data;
      }

      const { data, error } = await apiClient.POST("/api/v1/suppliers", {
        body: {
          code: code.trim().toUpperCase(),
          name: name.trim(),
          nameSecondary: nameSecondary.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          address: address.trim() || null,
          paymentTermsDays: safeTerms,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createSupplier")));
      }
      return data;
    },
    onSuccess: (saved) => {
      setFormError(null);
      onSaved(saved);
    },
    onError: (err) => {
      setFormError(
        err instanceof Error
          ? err.message
          : isEdit
            ? t("purchases.errors.updateSupplierProduct")
            : t("purchases.errors.createSupplier"),
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    saveMutation.mutate();
  }

  const formId = isEdit ? "supplier-detail-edit-form" : "purchases-create-supplier-form";
  const detailHref = supplier ? `/admin/purchases/suppliers/${supplier.id}` : suppliersListHref;

  return (
    <div className="space-y-3" data-testid={isEdit ? "supplier-edit-page" : "supplier-create-page"}>
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={returnToHref}
        backLabel={isEdit ? t("actions.back") : t("detailNav.backToList")}
        breadcrumbs={
          isEdit && supplier
            ? [
                { label: t("pages.purchases.title"), href: "/admin/purchases" },
                { label: t("purchases.tabSuppliers"), href: suppliersListHref },
                { label: supplier.code, href: detailHref },
                { label: t("actions.edit") },
              ]
            : [
                { label: t("pages.purchases.title"), href: "/admin/purchases" },
                { label: t("purchases.tabSuppliers"), href: suppliersListHref },
                { label: t("purchases.newSupplierButton") },
              ]
        }
        title={
          isEdit && supplier
            ? t("detailNav.editItem", { name: supplier.code })
            : t("purchases.createSupplierTitle")
        }
        subtitle={isEdit ? t("detailNav.unsavedChangesWarning") : t("purchases.createSupplierDesc")}
        badge={
          isEdit && supplier ? (
            <StatusBadge status={supplier.isActive ? "ACTIVE" : "INACTIVE"} size="md" />
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild variant="outline" size="sm">
              <Link href={returnToHref}>{t("common.cancel")}</Link>
            </Button>
            <Button type="submit" form={formId} size="sm" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? t("actions.saving")
                : isEdit
                  ? t("actions.saveChanges")
                  : t("purchases.createSupplierButton")}
            </Button>
          </div>
        }
      />

      {formError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("purchases.supplierErrorTitle")}</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      <Card variant="surface">
        <CardHeader>
          <CardTitle>
            {isEdit ? t("detailNav.editSupplier") : t("purchases.createSupplierTitle")}
          </CardTitle>
          <CardDescription>{t("purchases.createSupplierDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isEdit && supplier ? (
            <DetailSummaryGrid>
              <DetailField label={t("table.code")} value={supplier.code} mono />
              <DetailField
                label={t("table.status")}
                value={<StatusBadge status={supplier.isActive ? "ACTIVE" : "INACTIVE"} />}
              />
            </DetailSummaryGrid>
          ) : null}

          <form id={formId} onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
            {!isEdit ? (
              <div className="space-y-1.5">
                <Label htmlFor="sup-code">{t("purchases.supplierCodeLabel")}</Label>
                <Input
                  id="sup-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="SUP-MAIN"
                  required
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-sup-name" : "sup-name"}>
                {t("purchases.supplierNameLabel")}
              </Label>
              <Input
                id={isEdit ? "edit-sup-name" : "sup-name"}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("purchases.supplierNamePlaceholder")}
                required
              />
            </div>

            <div className={isEdit ? "space-y-1.5" : "space-y-1.5 sm:col-span-2"}>
              <Label htmlFor={isEdit ? "edit-sup-name-secondary" : "sup-name-secondary"}>
                {t("common.secondaryNameLabel")}
              </Label>
              <Input
                id={isEdit ? "edit-sup-name-secondary" : "sup-name-secondary"}
                value={nameSecondary}
                onChange={(event) => setNameSecondary(event.target.value)}
                placeholder={t("common.secondaryNamePlaceholder")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-sup-phone" : "sup-phone"}>
                {t("common.phoneOptional")}
              </Label>
              <Input
                id={isEdit ? "edit-sup-phone" : "sup-phone"}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="09400000100"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-sup-email" : "sup-email"}>
                {t("common.emailOptional")}
              </Label>
              <Input
                id={isEdit ? "edit-sup-email" : "sup-email"}
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="ap@supplier.mm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={isEdit ? "edit-sup-terms" : "sup-terms"}>
                {t("purchases.supplierTermsLabel")}
              </Label>
              <Input
                id={isEdit ? "edit-sup-terms" : "sup-terms"}
                type="number"
                min={0}
                value={termsDays}
                onChange={(event) => setTermsDays(event.target.value)}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={isEdit ? "edit-sup-address" : "sup-address"}>
                {t("common.addressOptional")}
              </Label>
              <Input
                id={isEdit ? "edit-sup-address" : "sup-address"}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder={t("purchases.supplierAddressPlaceholder")}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3 sm:col-span-2">
              <Button asChild variant="ghost" size="sm">
                <Link href={returnToHref}>{t("common.cancel")}</Link>
              </Button>
              <Button type="submit" size="sm" disabled={saveMutation.isPending}>
                {saveMutation.isPending
                  ? t("actions.saving")
                  : isEdit
                    ? t("actions.saveChanges")
                    : t("purchases.createSupplierButton")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
