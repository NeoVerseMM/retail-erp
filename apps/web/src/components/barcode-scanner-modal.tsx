"use client";

import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  ScanBarcode,
} from "lucide-react";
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
import {
  createNativeBarcodeDetector,
  createZxingBarcodeReader,
  decodeBarcodeFromVideoFrame,
} from "@/lib/barcode-decoder";

const DEFAULT_DEV_HTTPS_PORT = "3443";

export type BarcodeScanOutcome =
  | {
      readonly status: "added" | "assigned";
      readonly code: string;
      readonly title: string;
      readonly subtitle?: string;
    }
  | {
      readonly status: "not_found" | "error";
      readonly code: string;
      readonly title: string;
      readonly subtitle?: string;
    }
  | {
      readonly status: "multiple";
      readonly code: string;
      readonly title: string;
    };

function playToneSequence(
  notes: ReadonlyArray<{
    readonly freq: number;
    readonly startOffset: number;
    readonly duration: number;
    readonly type?: OscillatorType;
  }>,
): void {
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
    let maxEnd = 0;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type ?? "sine";
      osc.frequency.value = note.freq;
      gain.gain.value = 0.07;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const startAt = ctx.currentTime + note.startOffset;
      const stopAt = startAt + note.duration;
      if (stopAt > maxEnd) {
        maxEnd = stopAt;
      }
      osc.start(startAt);
      osc.stop(stopAt);
    }
    window.setTimeout(
      () => {
        void ctx.close().catch(() => undefined);
      },
      Math.ceil(maxEnd * 1000) + 120,
    );
  } catch {
    // Ignore audio context restrictions cleanly.
  }
}

function playScanSuccessBeep(): void {
  playToneSequence([{ freq: 1046.5, startOffset: 0, duration: 0.075, type: "sine" }]);
}

function playScanNotFoundBeep(): void {
  playToneSequence([
    { freq: 330, startOffset: 0, duration: 0.09, type: "triangle" },
    { freq: 246.94, startOffset: 0.11, duration: 0.12, type: "triangle" },
  ]);
}

async function tryEnableContinuousAutofocus(stream: MediaStream): Promise<void> {
  const [videoTrack] = stream.getVideoTracks();
  if (!videoTrack || typeof videoTrack.getCapabilities !== "function") {
    return;
  }
  try {
    const capabilities = videoTrack.getCapabilities() as MediaTrackCapabilities & {
      focusMode?: readonly string[];
    };
    if (Array.isArray(capabilities.focusMode) && capabilities.focusMode.includes("continuous")) {
      await videoTrack.applyConstraints({
        advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
      });
    }
  } catch {
    // Ignore unsupported focus constraints cleanly.
  }
}

export interface BarcodeScannerModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onScan: (
    barcode: string,
  ) => Promise<BarcodeScanOutcome | void> | BarcodeScanOutcome | void;
  readonly mode?: "pos" | "assign";
}

interface BarcodeScannerBodyProps {
  readonly onClose: () => void;
  readonly onScan: (
    barcode: string,
  ) => Promise<BarcodeScanOutcome | void> | BarcodeScanOutcome | void;
  readonly mode: "pos" | "assign";
}

type ActiveFeedbackState =
  | { readonly kind: "idle" }
  | { readonly kind: "looking_up"; readonly code: string }
  | {
      readonly kind: "success";
      readonly code: string;
      readonly title: string;
      readonly subtitle?: string;
    }
  | {
      readonly kind: "warning";
      readonly code: string;
      readonly title: string;
      readonly subtitle?: string;
    };

function BarcodeScannerBody({ onClose, onScan, mode }: BarcodeScannerBodyProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);
  const lookupInFlightRef = useRef<boolean>(false);
  const lastCameraScanRef = useRef<{ code: string | null; atMs: number | null }>({
    code: null,
    atMs: null,
  });

  const canStreamLiveVideo =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const isInsecureHttpOrigin =
    typeof window !== "undefined" &&
    window.location.protocol === "http:" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1" &&
    !window.isSecureContext;

  const currentOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const httpsScannerUrl =
    typeof window !== "undefined"
      ? `https://${window.location.hostname}:${DEFAULT_DEV_HTTPS_PORT}${window.location.pathname}${window.location.search}`
      : "";

  const [codeInput, setCodeInput] = useState("");
  const [continuous, setContinuous] = useState(mode === "pos");
  const [addedCount, setAddedCount] = useState(0);
  const [feedback, setFeedback] = useState<ActiveFeedbackState>({ kind: "idle" });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [frameFlash, setFrameFlash] = useState<"none" | "success" | "warning">("none");

  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active" | "error">(
    canStreamLiveVideo ? "starting" : "idle",
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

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

  const triggerFrameFlash = useCallback((variant: "success" | "warning") => {
    setFrameFlash(variant);
    window.setTimeout(() => {
      if (mountedRef.current) {
        setFrameFlash("none");
      }
    }, 550);
  }, []);

  const commitScan = useCallback(
    async (rawValue: string) => {
      if (lookupInFlightRef.current) {
        return;
      }
      const check = validateBarcodeInput(rawValue);
      if (!check.valid) {
        setValidationError(t.modules.pos.scannerTooLongError);
        return;
      }
      if (!check.normalized) {
        return;
      }

      const code = check.normalized;
      setValidationError(null);
      setCameraError(null);
      setCodeInput("");

      if (mode === "assign") {
        playScanSuccessBeep();
        await onScan(code);
        if (mountedRef.current) {
          stopCamera();
          onClose();
        }
        return;
      }

      lookupInFlightRef.current = true;
      setFeedback({ kind: "looking_up", code });

      try {
        const outcome = await onScan(code);
        if (!mountedRef.current) {
          return;
        }

        if (!outcome || outcome.status === "added" || outcome.status === "assigned") {
          playScanSuccessBeep();
          triggerFrameFlash("success");
          setAddedCount((prev) => prev + 1);
          setFeedback({
            kind: "success",
            code,
            title: outcome?.title ?? formatMessage(t.modules.pos.scannerLastScanned, { code }),
            ...(outcome && "subtitle" in outcome && outcome.subtitle
              ? { subtitle: outcome.subtitle }
              : {}),
          });

          if (!continuous) {
            stopCamera();
            onClose();
            return;
          }
        } else if (outcome.status === "multiple") {
          playScanSuccessBeep();
          stopCamera();
          onClose();
          return;
        } else {
          // Product not found or API lookup error: keep scanner open and alert the user!
          playScanNotFoundBeep();
          triggerFrameFlash("warning");
          setFeedback({
            kind: "warning",
            code,
            title: outcome.title,
            ...(outcome.subtitle ? { subtitle: outcome.subtitle } : {}),
          });
        }
      } finally {
        lookupInFlightRef.current = false;
        const isTouchDevice =
          typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
        if (!isTouchDevice && mountedRef.current) {
          window.requestAnimationFrame(() => {
            inputRef.current?.focus();
          });
        }
      }
    },
    [
      continuous,
      mode,
      onClose,
      onScan,
      stopCamera,
      t.modules.pos.scannerLastScanned,
      t.modules.pos.scannerTooLongError,
      triggerFrameFlash,
    ],
  );

  const commitScanRef = useRef(commitScan);
  useEffect(() => {
    commitScanRef.current = commitScan;
  }, [commitScan]);

  const startCamera = useCallback(
    async (requestedFacing: "environment" | "user") => {
      stopCamera();
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState("idle");
        return;
      }

      setCameraState("starting");
      setCameraError(null);

      try {
        const [nativeDetector, stream] = await Promise.all([
          createNativeBarcodeDetector(),
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: requestedFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          }),
        ]);

        if (!mountedRef.current) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }

        await tryEnableContinuousAutofocus(stream);
        const zxingReader = createZxingBarcodeReader();
        const scratchCanvas = document.createElement("canvas");
        const rotatedCanvas = document.createElement("canvas");
        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => undefined);
        }

        setCameraState("active");
        let detecting = false;
        let frameIndex = 0;
        scanIntervalRef.current = window.setInterval(() => {
          const activeVideo = videoRef.current;
          if (
            !activeVideo ||
            activeVideo.readyState < 2 ||
            detecting ||
            lookupInFlightRef.current
          ) {
            return;
          }
          detecting = true;
          frameIndex += 1;
          const checkVertical = frameIndex % 2 === 0;
          void decodeBarcodeFromVideoFrame(
            activeVideo,
            scratchCanvas,
            rotatedCanvas,
            nativeDetector,
            zxingReader,
            checkVertical,
          )
            .then((raw) => {
              if (!raw || lookupInFlightRef.current) {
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
                void commitScanRef.current(raw);
              }
            })
            .catch(() => undefined)
            .finally(() => {
              detecting = false;
            });
        }, 150);
      } catch {
        if (!mountedRef.current) {
          return;
        }
        stopCamera();
        setCameraState("error");
        setCameraError(t.modules.pos.scannerCameraPermissionDenied);
      }
    },
    [stopCamera, t.modules.pos.scannerCameraPermissionDenied],
  );

  useEffect(() => {
    mountedRef.current = true;
    const isTouchDevice =
      typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    const rafId = window.requestAnimationFrame(() => {
      if (!isTouchDevice || !canStreamLiveVideo) {
        inputRef.current?.focus();
      }
      if (canStreamLiveVideo) {
        void startCamera("environment");
      }
    });
    return () => {
      mountedRef.current = false;
      window.cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [canStreamLiveVideo, startCamera, stopCamera]);

  function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!codeInput.trim() || lookupInFlightRef.current) {
      return;
    }
    void commitScan(codeInput);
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

  const guideBorderClass =
    frameFlash === "success"
      ? "border-emerald-300 bg-emerald-400/20 scale-[1.02]"
      : frameFlash === "warning"
        ? "border-amber-400 bg-amber-500/20"
        : "border-emerald-400/95";

  return (
    <div className="space-y-3.5">
      {/* Live In-App Camera Barcode Scanner */}
      <div className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Camera className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
              {t.modules.pos.scannerCameraTitle}
            </span>
            {mode === "pos" && addedCount > 0 ? (
              <span
                className="rounded-[var(--radius-pill)] bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--status-success-fg)] tabular-nums"
                data-testid="barcode-scanner-added-count"
              >
                {formatMessage(t.modules.pos.scannerScanCountBadge, { count: addedCount })}
              </span>
            ) : null}
          </div>
          {canStreamLiveVideo ? (
            <div className="flex flex-wrap items-center gap-2">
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
                variant={cameraState === "active" ? "secondary" : "default"}
                onClick={handleToggleCamera}
                disabled={cameraState === "starting"}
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
          ) : null}
        </div>

        {isInsecureHttpOrigin && !canStreamLiveVideo ? (
          <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-panel)] p-3">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {formatMessage(t.modules.pos.scannerHttpsRequiredHint, {
                origin: currentOrigin,
                httpsUrl: `https://${typeof window !== "undefined" ? window.location.hostname : ""}:${DEFAULT_DEV_HTTPS_PORT}`,
              })}
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (httpsScannerUrl) {
                  window.location.assign(httpsScannerUrl);
                }
              }}
              data-testid="barcode-scanner-open-https-btn"
            >
              <Lock className="mr-1.5 size-3.5" aria-hidden="true" />
              {t.modules.pos.scannerOpenHttpsButton}
            </Button>
          </div>
        ) : !canStreamLiveVideo ? (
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
            <div
              className={`relative h-28 w-4/5 max-w-xs rounded-lg border-2 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)] transition-all duration-150 ${guideBorderClass}`}
            >
              <div className="absolute inset-x-2 top-1/2 h-0.5 -translate-y-1/2 bg-emerald-400/80 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            </div>
            <span className="mt-2 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white">
              {t.modules.pos.scannerCameraGuide}
            </span>
          </div>
        </div>
      </div>

      {/* Live Scan Action Status Banner (Always Visible in POS Mode) */}
      {mode === "pos" ? (
        <div role="status" aria-live="polite" data-testid="barcode-scanner-status-banner">
          {feedback.kind === "looking_up" ? (
            <div className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-3 py-2.5 text-xs text-[var(--text-primary)]">
              <Loader2
                className="size-4 shrink-0 animate-spin text-[var(--accent-interactive)]"
                aria-hidden="true"
              />
              <span className="font-medium">
                {formatMessage(t.modules.pos.scannerLookingUp, { code: feedback.code })}
              </span>
            </div>
          ) : feedback.kind === "success" ? (
            <div
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--status-success-border,rgba(16,185,129,0.35))] bg-[var(--status-success-bg)] px-3 py-2.5 text-xs"
              data-testid="barcode-scanner-last-scanned"
            >
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-[var(--status-success-fg)]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="leading-snug font-semibold break-words text-[var(--status-success-fg)]">
                  {feedback.title}
                </p>
                {feedback.subtitle ? (
                  <p className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {feedback.subtitle}
                  </p>
                ) : null}
              </div>
            </div>
          ) : feedback.kind === "warning" ? (
            <div
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--status-warning-border,rgba(245,158,11,0.4))] bg-[var(--status-warning-bg)] px-3 py-2.5 text-xs"
              data-testid="barcode-scanner-not-found"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-[var(--status-warning-fg)]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="leading-snug font-semibold break-words text-[var(--status-warning-fg)]">
                  {feedback.title}
                </p>
                {feedback.subtitle ? (
                  <p className="leading-relaxed text-[11px] text-[var(--text-secondary)]">
                    {feedback.subtitle}
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              <ScanBarcode
                className="size-4 shrink-0 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <span>{t.modules.pos.scannerIdlePrompt}</span>
            </div>
          )}
        </div>
      ) : null}

      {/* USB / Bluetooth Hardware Scanner & Manual Code Entry */}
      <form onSubmit={handleFormSubmit} className="space-y-1.5">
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
            disabled={!codeInput.trim() || feedback.kind === "looking_up"}
            data-testid="barcode-scanner-submit-btn"
          >
            <ScanBarcode className="mr-1.5 size-4" aria-hidden="true" />
            {mode === "pos" ? t.modules.pos.scannerAddCartButton : t.modules.pos.scannerApplyButton}
          </Button>
        </div>
      </form>

      {validationError ? (
        <Alert variant="destructive">
          <AlertDescription>{validationError}</AlertDescription>
        </Alert>
      ) : null}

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
          variant={mode === "pos" && addedCount > 0 ? "default" : "outline"}
          onClick={() => {
            stopCamera();
            onClose();
          }}
          data-testid="barcode-scanner-close-btn"
        >
          {mode === "pos" && addedCount > 0 ? t.modules.pos.scannerDoneButton : t.common.close}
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
