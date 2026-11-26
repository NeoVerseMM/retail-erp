export interface BoundPosTerminal {
  readonly domainCode: string;
  readonly terminalId: string;
  readonly terminalName: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly cashDrawerId: string;
  readonly cashDrawerName: string;
  readonly deviceToken: string;
  readonly boundAt: string;
}

const STORAGE_KEY = "retail-erp:bound-pos-terminal";
const TERMINAL_CHANGED_EVENT = "retail-erp:terminal-changed";

let cachedRaw: string | null | undefined;
let cachedParsed: BoundPosTerminal | null = null;

function isValidBoundTerminal(candidate: unknown): candidate is BoundPosTerminal {
  if (typeof candidate !== "object" || candidate === null) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  return (
    typeof obj["domainCode"] === "string" &&
    obj["domainCode"].trim().length > 0 &&
    typeof obj["terminalId"] === "string" &&
    obj["terminalId"].trim().length > 0 &&
    typeof obj["terminalName"] === "string" &&
    typeof obj["branchId"] === "string" &&
    typeof obj["branchName"] === "string" &&
    typeof obj["cashDrawerId"] === "string" &&
    typeof obj["cashDrawerName"] === "string" &&
    typeof obj["deviceToken"] === "string" &&
    obj["deviceToken"].trim().length >= 16 &&
    typeof obj["boundAt"] === "string"
  );
}

export function readBoundTerminal(): BoundPosTerminal | null {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = null;
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    cachedParsed = isValidBoundTerminal(parsed) ? parsed : null;
    return cachedParsed;
  } catch {
    cachedRaw = null;
    cachedParsed = null;
    return null;
  }
}

export function getBoundTerminalServerSnapshot(): BoundPosTerminal | null {
  return null;
}

export function saveBoundTerminal(binding: BoundPosTerminal): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  const normalized: BoundPosTerminal = {
    ...binding,
    domainCode: binding.domainCode.trim().toUpperCase(),
    terminalId: binding.terminalId.trim(),
    terminalName: binding.terminalName.trim() || "Counter Terminal",
    branchName: binding.branchName.trim() || "Main Branch",
    cashDrawerName: binding.cashDrawerName.trim() || "Counter Drawer",
    deviceToken: binding.deviceToken.trim(),
  };
  const serialized = JSON.stringify(normalized);
  window.localStorage.setItem(STORAGE_KEY, serialized);
  cachedRaw = serialized;
  cachedParsed = normalized;
  window.dispatchEvent(new CustomEvent(TERMINAL_CHANGED_EVENT));
}

export function clearBoundTerminal(): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  window.localStorage.removeItem(STORAGE_KEY);
  cachedRaw = null;
  cachedParsed = null;
  window.dispatchEvent(new CustomEvent(TERMINAL_CHANGED_EVENT));
}

export function subscribeBoundTerminal(listener: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      listener();
    }
  };
  const handleLocalChange = () => {
    listener();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(TERMINAL_CHANGED_EVENT, handleLocalChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(TERMINAL_CHANGED_EVENT, handleLocalChange);
  };
}
