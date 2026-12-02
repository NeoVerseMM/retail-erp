"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { invalidateAllRoleQueries } from "@/lib/query-keys";
import type { RoleItemDto } from "./permission-helpers";

interface RoleDeleteDialogProps {
  readonly open: boolean;
  readonly role: RoleItemDto | null;
  readonly onClose: () => void;
  readonly onDeleted: (role: RoleItemDto) => void;
}

function RoleDeleteDialogBody({
  role,
  onClose,
  onDeleted,
}: {
  readonly role: RoleItemDto;
  readonly onClose: () => void;
  readonly onDeleted: (role: RoleItemDto) => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const { error } = await apiClient.DELETE("/api/v1/roles/{id}", {
        params: { path: { id: role.id } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("users.unableDeleteRoleError")));
      }
      return role;
    },
    onSuccess: async (deleted) => {
      setErrorMessage(null);
      await invalidateAllRoleQueries(queryClient);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onDeleted(deleted);
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : t("users.unableDeleteRoleError"));
    },
  });

  return (
    <div className="space-y-3">
      {errorMessage ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("users.cannotDeleteRoleTitle")}</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button
          type="button"
          variant="destructive"
          data-testid="role-delete-confirm"
          disabled={deleteMutation.isPending}
          onClick={() => deleteMutation.mutate()}
        >
          {deleteMutation.isPending
            ? t("actions.deleting")
            : t("staffPermissions.deleteConfirmButton")}
        </Button>
      </div>
    </div>
  );
}

export function RoleDeleteDialog({ open, role, onClose, onDeleted }: RoleDeleteDialogProps) {
  const { t } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={
        role
          ? `${t("staffPermissions.deleteDialogTitle")}: ${role.name}`
          : t("staffPermissions.deleteDialogTitle")
      }
      description={t("staffPermissions.deleteDialogBody")}
      testId="role-delete-dialog"
    >
      {open && role ? (
        <RoleDeleteDialogBody key={role.id} role={role} onClose={onClose} onDeleted={onDeleted} />
      ) : null}
    </ModalDialog>
  );
}
