"use client";

import { Camera, CameraOff, CheckCircle2, RefreshCw, ScanBarcode } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  BARCODE_MAX_LENGTH,
  shouldAcceptCameraScan,
  validateBarcodeInput,
} from "@/features/pos/barcode-helpers";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";

interface BrowserDetectedBarcode {
  readonly rawValue?: string;
}

interface BrowserBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<readonly BrowserDetectedBarcode[]>;
}

interface BrowserBarcodeDetectorConstructor {
  new (options?: { readonly formats?: readonly string[] }): BrowserBarcodeDetector;
  getSupportedFormats?: () => Promise<readonly string[]>;
}

const PREFERRED_BARCODE_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "code_93",
  "itf",
  "codabar",
  "qr_code",
] as const;

function getBarcodeDetectorCtor(): BrowserBarcodeDetectorConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window & { BarcodeDetector?: BrowserBarcodeDetectorConstructor };
  return typeof win.BarcodeDetector === "function" ? win.BarcodeDetector : null;
}

function playScanBeep(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1046.5;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
    osc.onended = () => {
      void ctx.close().catch(() => undefined);
    };
  } catch {
    // Ignore audio context restrictions cleanly.
  }
}

export interface BarcodeScannerModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onScan: (barcode: string) => void;
  readonly mode?: "pos" | "assign";
}

interface BarcodeScannerBodyProps {
  readonly onClose: () => void;
  readonly onScan: (barcode: string) => void;
  readonly mode: "pos" | "assign";
}

function BarcodeScannerBody({ onClose, onScan, mode }: BarcodeScannerBodyProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const lastCameraScanRef = useRef<{ code: string | null; atMs: number | null }>({
    code: null,
    atMs: null,
  });

  const [codeInput, setCodeInput] = useState("");
  const [continuous, setContinuous] = useState(mode === "pos");
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active" | "error">("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  const detectorSupported =
    typeof window !== "undefined" &&
    getBarcodeDetectorCtor() !== null &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current !== null) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const commitScan = useCallback(
    (rawValue: string) => {
      const check = validateBarcodeInput(rawValue);
      if (!check.valid) {
        setValidationError(t.modules.pos.scannerTooLongError);
        return;
      }
      if (!check.normalized) {
        return;
      }
      setValidationError(null);
      playScanBeep();
      setLastScanned(check.normalized);
      setCodeInput("");
      onScan(check.normalized);

      if (mode === "assign" || !continuous) {
        stopCamera();
        onClose();
        return;
      }

      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    },
    [continuous, mode, onClose, onScan, stopCamera, t.modules.pos.scannerTooLongError],
  );

  const commitScanRef = useRef(commitScan);
  useEffect(() => {
    commitScanRef.current = commitScan;
  }, [commitScan]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = useCallback(
    async (requestedFacing: "environment" | "user") => {
      stopCamera();
      const DetectorCtor = getBarcodeDetectorCtor();
      if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
        setCameraState("error");
        setCameraError(t.modules.pos.scannerCameraUnsupported);
        return;
      }

      setCameraState("starting");
      setCameraError(null);

      try {
        let formats: readonly string[] = PREFERRED_BARCODE_FORMATS;
        if (typeof DetectorCtor.getSupportedFormats === "function") {
          const browserFormats = await DetectorCtor.getSupportedFormats();
          const filtered = PREFERRED_BARCODE_FORMATS.filter((fmt) => browserFormats.includes(fmt));
          if (filtered.length > 0) {
            formats = filtered;
          }
        }
        const detector = new DetectorCtor({ formats });
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => undefined);
        }

        setCameraState("active");
        let detecting = false;
        scanIntervalRef.current = window.setInterval(() => {
          const activeVideo = videoRef.current;
          if (!activeVideo || activeVideo.readyState < 2 || detecting) {
            return;
          }
          detecting = true;
          void detector
            .detect(activeVideo)
            .then((results) => {
              const hit = results.find((item) => Boolean(item.rawValue?.trim()));
              const raw = hit?.rawValue?.trim();
              if (!raw) {
                return;
              }
              const nowMs = Date.now();
              if (
                shouldAcceptCameraScan(
                  lastCameraScanRef.current.code,
                  lastCameraScanRef.current.atMs,
                  raw,
                  nowMs,
                )
              ) {
                lastCameraScanRef.current = { code: raw, atMs: nowMs };
                commitScanRef.current(raw);
              }
            })
            .catch(() => undefined)
            .finally(() => {
              detecting = false;
            });
        }, 160);
      } catch {
        stopCamera();
        setCameraState("error");
        setCameraError(t.modules.pos.scannerCameraPermissionDenied);
      }
    },
    [
      stopCamera,
      t.modules.pos.scannerCameraPermissionDenied,
      t.modules.pos.scannerCameraUnsupported,
    ],
  );

  function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!codeInput.trim()) {
      return;
    }
    commitScan(codeInput);
  }

  function handleToggleCamera(): void {
    if (cameraState === "active" || cameraState === "starting") {
      stopCamera();
      setCameraState("idle");
      return;
    }
    void startCamera(facingMode);
  }

  function handleSwitchCamera(): void {
    const nextFacing = facingMode === "environment" ? "user" : "environment";
    setFacingMode(nextFacing);
    if (cameraState === "active") {
      void startCamera(nextFacing);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleFormSubmit} className="space-y-2">
        <Label htmlFor="barcode-scanner-input">{t.modules.pos.scannerInputLabel}</Label>
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <Input
            ref={inputRef}
            id="barcode-scanner-input"
            value={codeInput}
            maxLength={BARCODE_MAX_LENGTH}
            onChange={(event) => {
              setCodeInput(event.target.value);
              if (validationError) {
                setValidationError(null);
              }
            }}
            placeholder={t.modules.pos.scannerInputPlaceholder}
            autoComplete="off"
            className="min-w-0 flex-1 font-mono"
            data-testid="barcode-scanner-input"
          />
          <Button
            type="submit"
            disabled={!codeInput.trim()}
            data-testid="barcode-scanner-submit-btn"
          >
            <ScanBarcode className="mr-1.5 size-4" aria-hidden="true" />
            {mode === "pos" ? t.modules.pos.scannerAddCartButton : t.modules.pos.scannerApplyButton}
          </Button>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">{t.modules.pos.scannerReadyHint}</p>
      </form>

      {validationError ? (
        <Alert variant="destructive">
          <AlertDescription>{validationError}</AlertDescription>
        </Alert>
      ) : null}

      {lastScanned ? (
        <div
          className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
          data-testid="barcode-scanner-last-scanned"
        >
          <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span className="truncate font-mono">
            {formatMessage(t.modules.pos.scannerLastScanned, { code: lastScanned })}
          </span>
        </div>
      ) : null}

      <div className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <Camera className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
            {t.modules.pos.scannerCameraTitle}
          </span>
          <div className="flex items-center gap-2">
            {cameraState === "active" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleSwitchCamera}
                data-testid="barcode-scanner-switch-camera-btn"
              >
                <RefreshCw className="mr-1.5 size-3.5" aria-hidden="true" />
                {t.modules.pos.scannerSwitchCamera}
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant={cameraState === "active" ? "secondary" : "outline"}
              onClick={handleToggleCamera}
              disabled={!detectorSupported || cameraState === "starting"}
              data-testid="barcode-scanner-toggle-camera-btn"
            >
              {cameraState === "active" ? (
                <>
                  <CameraOff className="mr-1.5 size-3.5" aria-hidden="true" />
                  {t.modules.pos.scannerStopCamera}
                </>
              ) : (
                <>
                  <Camera className="mr-1.5 size-3.5" aria-hidden="true" />
                  {cameraState === "starting"
                    ? t.modules.pos.scannerCameraStarting
                    : t.modules.pos.scannerStartCamera}
                </>
              )}
            </Button>
          </div>
        </div>

        {!detectorSupported ? (
          <p className="text-xs text-[var(--text-secondary)]">
            {t.modules.pos.scannerCameraUnsupported}
          </p>
        ) : null}

        {cameraError ? (
          <Alert variant="destructive">
            <AlertDescription>{cameraError}</AlertDescription>
          </Alert>
        ) : null}

        <div
          className={
            cameraState === "active" || cameraState === "starting"
              ? "relative aspect-video w-full overflow-hidden rounded-[var(--radius-control)] bg-black"
              : "hidden"
          }
        >
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="h-full w-full object-cover"
            data-testid="barcode-scanner-video"
          />
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4">
            <div className="h-28 w-4/5 max-w-xs rounded-lg border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            <span className="mt-2 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white">
              {t.modules.pos.scannerCameraGuide}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {mode === "pos" ? (
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={continuous}
              onChange={(event) => setContinuous(event.target.checked)}
              className="size-4 rounded border-[var(--border-default)] accent-[var(--accent-interactive)]"
              data-testid="barcode-scanner-continuous-checkbox"
            />
            <span>{t.modules.pos.scannerContinuousLabel}</span>
          </label>
        ) : (
          <span />
        )}

        <Button
          type="button"
          variant="outline"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          data-testid="barcode-scanner-close-btn"
        >
          {t.common.close}
        </Button>
      </div>
    </div>
  );
}

export function BarcodeScannerModal({
  open,
  onClose,
  onScan,
  mode = "pos",
}: BarcodeScannerModalProps) {
  const { t } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.modules.pos.scannerModalTitle}
      description={
        mode === "pos" ? t.modules.pos.scannerModalDescPos : t.modules.pos.scannerModalDescAssign
      }
      maxWidthClassName="max-w-lg"
      testId="barcode-scanner-modal"
    >
      {open ? <BarcodeScannerBody onClose={onClose} onScan={onScan} mode={mode} /> : null}
    </ModalDialog>
  );
}
