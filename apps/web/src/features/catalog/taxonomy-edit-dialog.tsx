"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import {
  collectCategoryDescendantIds,
  normalizeSecondaryNameInput,
} from "@/features/catalog/taxonomy-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useToast } from "@/providers/toast-provider";

type CategoryItemDto = components["schemas"]["CategoryItemDto"];
type BrandItemDto = components["schemas"]["BrandItemDto"];
type UnitItemDto = components["schemas"]["UnitItemDto"];

export type TaxonomyEditTarget =
  | { readonly kind: "category"; readonly item: CategoryItemDto }
  | { readonly kind: "brand"; readonly item: BrandItemDto }
  | { readonly kind: "unit"; readonly item: UnitItemDto };

interface TaxonomyEditDialogProps {
  readonly target: TaxonomyEditTarget;
  /** Every category (including archived) so the parent picker can exclude descendants. */
  readonly categories: readonly CategoryItemDto[];
  readonly onClose: () => void;
}

/**
 * Edit / archive dialog for categories, brands, and units. Mount it with
 * `key={target.item.id}` so form state resets per record.
 */
export function TaxonomyEditDialog({ target, categories, onClose }: TaxonomyEditDialogProps) {
  const { t } = useI18n();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [name, setName] = useState(target.item.name);
  const [nameSecondary, setNameSecondary] = useState(target.item.nameSecondary ?? "");
  const [parentId, setParentId] = useState(
    target.kind === "category" ? (target.item.parentId ?? "") : "",
  );
  const [code, setCode] = useState(target.kind === "unit" ? target.item.code : "");
  const [allowsDecimal, setAllowsDecimal] = useState(
    target.kind === "unit" ? target.item.allowsDecimal : false,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isArchived =
    target.kind === "unit" ? false : Boolean(target.item.archivedAt) || !target.item.isActive;

  const parentOptions = (() => {
    if (target.kind !== "category") {
      return [];
    }
    const blocked = collectCategoryDescendantIds(categories, target.item.id);
    return categories.filter(
      (category) =>
        category.id !== target.item.id &&
        !blocked.has(category.id) &&
        category.isActive &&
        !category.archivedAt,
    );
  })();

  const saveMutation = useMutation({
    mutationFn: async (override?: { readonly isActive: boolean }) => {
      const common = {
        name: name.trim(),
        nameSecondary: normalizeSecondaryNameInput(nameSecondary),
      };

      if (target.kind === "category") {
        const { data, error } = await apiClient.PATCH("/api/v1/categories/{id}", {
          params: { path: { id: target.item.id } },
          body: {
            ...(override
              ? { isActive: override.isActive }
              : { ...common, parentId: parentId || null }),
          },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, t("catalog.taxonomy.updateError")));
        }
        return data.name;
      }

      if (target.kind === "brand") {
        const { data, error } = await apiClient.PATCH("/api/v1/brands/{id}", {
          params: { path: { id: target.item.id } },
          body: { ...(override ? { isActive: override.isActive } : common) },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, t("catalog.taxonomy.updateError")));
        }
        return data.name;
      }

      const { data, error } = await apiClient.PATCH("/api/v1/units/{id}", {
        params: { path: { id: target.item.id } },
        body: { ...common, code: code.trim().toUpperCase(), allowsDecimal },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.taxonomy.updateError")));
      }
      return data.name;
    },
    onSuccess: (savedName, override) => {
      const messageKey = override
        ? override.isActive
          ? "catalog.taxonomy.restoredToast"
          : "catalog.taxonomy.archivedToast"
        : "catalog.taxonomy.updatedToast";
      pushToast({ title: t(messageKey, { name: savedName }), variant: "success" });
      const rootKey =
        target.kind === "category" ? "categories" : target.kind === "brand" ? "brands" : "units";
      void queryClient.invalidateQueries({ queryKey: [rootKey] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      onClose();
    },
    onError: (error) => {
      setErrorMessage(error instanceof Error ? error.message : t("catalog.taxonomy.updateError"));
    },
  });

  const titleKey =
    target.kind === "category"
      ? "catalog.taxonomy.editCategoryTitle"
      : target.kind === "brand"
        ? "catalog.taxonomy.editBrandTitle"
        : "catalog.taxonomy.editUnitTitle";

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    saveMutation.mutate(undefined);
  }

  return (
    <ModalDialog
      open
      onClose={onClose}
      title={t(titleKey)}
      description={t("catalog.taxonomy.editDescription")}
      testId="catalog-taxonomy-edit-dialog"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {errorMessage ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        {target.kind === "unit" ? (
          <div className="space-y-1.5">
            <Label htmlFor="taxonomy-edit-code">{t("table.code")}</Label>
            <Input
              id="taxonomy-edit-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
              maxLength={16}
            />
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="taxonomy-edit-name">{t("table.name")}</Label>
          <Input
            id="taxonomy-edit-name"
            data-testid="taxonomy-edit-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={target.kind === "category" ? 2 : 1}
            maxLength={120}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="taxonomy-edit-name-secondary">{t("common.secondaryNameLabel")}</Label>
          <Input
            id="taxonomy-edit-name-secondary"
            data-testid="taxonomy-edit-name-secondary"
            value={nameSecondary}
            onChange={(event) => setNameSecondary(event.target.value)}
            placeholder={t("common.secondaryNamePlaceholder")}
            maxLength={120}
          />
        </div>

        {target.kind === "category" ? (
          <div className="space-y-1.5">
            <Label htmlFor="taxonomy-edit-parent">{t("catalog.taxonomy.parentLabel")}</Label>
            <Select
              id="taxonomy-edit-parent"
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
            >
              <option value="">{t("catalog.taxonomy.parentNone")}</option>
              {parentOptions.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        {target.kind === "unit" ? (
          <label className="erp-type-label flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
            <Checkbox
              checked={allowsDecimal}
              onChange={(event) => setAllowsDecimal(event.target.checked)}
            />
            {t("catalog.units.allowDecimalLabel")}
          </label>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          {target.kind === "unit" ? (
            <span className="erp-type-caption text-[var(--text-muted)]">
              {t("catalog.taxonomy.unitNoArchiveHint")}
            </span>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => {
                setErrorMessage(null);
                saveMutation.mutate({ isActive: isArchived });
              }}
              data-testid="taxonomy-archive-toggle"
            >
              {isArchived ? t("catalog.taxonomy.restoreButton") : t("actions.archive")}
            </Button>
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={saveMutation.isPending}
              data-testid="taxonomy-edit-save"
            >
              {saveMutation.isPending ? t("actions.saving") : t("actions.save")}
            </Button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
