"use client";

import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SELECT_FIELD_CLASSNAME } from "@/components/responsive-table";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth, type ResetDemoWorkspaceDto, type WorkspaceMode } from "@/providers/auth-provider";

interface DemoResetDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly workspaceMode: WorkspaceMode;
  readonly onSuccess?: (message: string) => void;
}

export function DemoResetDialog({ open, onClose, workspaceMode, onSuccess }: DemoResetDialogProps) {
  const { resetDemoWorkspace } = useAuth();
  const { t } = useI18n();
  const [preset, setPreset] = useState<ResetDemoWorkspaceDto["preset"]>("FULL_DEMO_DATA");
  const [confirmationText, setConfirmationText] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  if (workspaceMode === "LIVE") {
    return null;
  }

  const requiredPhrase = workspaceMode === "UAT" ? "RESET UAT" : "RESET DEMO";
  const isPhraseValid = confirmationText.trim().toUpperCase() === requiredPhrase;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!isPhraseValid) {
      setErrorMessage(`Type "${requiredPhrase}" exactly to confirm.`);
      return;
    }
    setErrorMessage(null);
    setIsPending(true);
    try {
      await resetDemoWorkspace({
        preset,
        confirmationText: confirmationText.trim(),
      });
      setConfirmationText("");
      onClose();
      onSuccess?.(t.settings.resetSuccessMessage);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to rotate sandbox workspace.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        setErrorMessage(null);
        setConfirmationText("");
        onClose();
      }}
      title={
        workspaceMode === "UAT" ? t.settings.resetModalTitleUat : t.settings.resetModalTitleDemo
      }
      description={t.settings.resetModalDesc}
      testId="demo-reset-dialog"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        {errorMessage ? (
          <Alert variant="destructive">
            <AlertTitle>Reset blocked</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="reset-workspace-preset">{t.settings.resetPresetLabel}</Label>
          <select
            id="reset-workspace-preset"
            className={SELECT_FIELD_CLASSNAME}
            value={preset}
            onChange={(e) => setPreset(e.target.value as ResetDemoWorkspaceDto["preset"])}
          >
            <option value="FULL_DEMO_DATA">{t.settings.presetFullDemo}</option>
            <option value="CLEAN_MASTER_ONLY">{t.settings.presetCleanMaster}</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reset-workspace-phrase">
            {t.settings.resetPhraseLabel}: <code>{requiredPhrase}</code>
          </Label>
          <Input
            id="reset-workspace-phrase"
            data-testid="reset-confirmation-input"
            autoComplete="off"
            spellCheck={false}
            placeholder={requiredPhrase}
            value={confirmationText}
            onChange={(e) => setConfirmationText(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            autoFocus
            onClick={() => {
              setErrorMessage(null);
              setConfirmationText("");
              onClose();
            }}
          >
            {t.common.cancel}
          </Button>
          <Button
            type="submit"
            variant="destructive"
            data-testid="confirm-reset-workspace-button"
            disabled={!isPhraseValid || isPending}
          >
            {isPending ? "..." : t.settings.resetSubmitButton}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
