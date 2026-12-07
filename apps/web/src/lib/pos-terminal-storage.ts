export interface BoundPosTerminal {
  readonly domainCode: string;
  readonly terminalId: string;
  readonly terminalName: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly cashDrawerId: string;
  readonly cashDrawerName: string;
  readonly boundAt: string;
}

const STORAGE_KEY = "retail-erp:bound-pos-terminal";
const TERMINAL_CHANGED_EVENT = "retail-erp:terminal-changed";

let cachedRaw: string | null | undefined;
let cachedParsed: BoundPosTerminal | null = null;

function sanitizeBoundTerminal(candidate: unknown): {
  readonly terminal: BoundPosTerminal | null;
  readonly hadLegacySecret: boolean;
} {
  if (typeof candidate !== "object" || candidate === null) {
    return { terminal: null, hadLegacySecret: false };
  }
  const obj = candidate as Record<string, unknown>;
  const hadLegacySecret = Object.prototype.hasOwnProperty.call(obj, "deviceToken");

  if (
    typeof obj["domainCode"] !== "string" ||
    obj["domainCode"].trim().length === 0 ||
    typeof obj["terminalId"] !== "string" ||
    obj["terminalId"].trim().length === 0 ||
    typeof obj["terminalName"] !== "string" ||
    typeof obj["branchId"] !== "string" ||
    typeof obj["branchName"] !== "string" ||
    typeof obj["cashDrawerId"] !== "string" ||
    typeof obj["cashDrawerName"] !== "string" ||
    typeof obj["boundAt"] !== "string"
  ) {
    return { terminal: null, hadLegacySecret };
  }

  return {
    terminal: {
      domainCode: obj["domainCode"].trim().toUpperCase(),
      terminalId: obj["terminalId"].trim(),
      terminalName: obj["terminalName"].trim() || "Counter Terminal",
      branchId: obj["branchId"],
      branchName: obj["branchName"].trim() || "Main Branch",
      cashDrawerId: obj["cashDrawerId"],
      cashDrawerName: obj["cashDrawerName"].trim() || "Counter Drawer",
      boundAt: obj["boundAt"],
    },
    hadLegacySecret,
  };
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
    const { terminal, hadLegacySecret } = sanitizeBoundTerminal(parsed);
    if (!terminal) {
      if (hadLegacySecret) {
        window.localStorage.removeItem(STORAGE_KEY);
        cachedRaw = null;
      }
      cachedParsed = null;
      return null;
    }

    // Scrub any legacy plaintext deviceToken from localStorage immediately on read.
    if (hadLegacySecret) {
      const sanitizedRaw = JSON.stringify(terminal);
      window.localStorage.setItem(STORAGE_KEY, sanitizedRaw);
      cachedRaw = sanitizedRaw;
    }
    cachedParsed = terminal;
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

/**
 * Returns `true` strictly when a bound POS terminal exists in local storage AND its
 * normalized `domainCode` matches the active authenticated tenant's `domainCode`.
 */
export function isBoundTerminalForTenant(
  bound: BoundPosTerminal | null,
  tenantDomainCode: string | null | undefined,
): bound is BoundPosTerminal {
  if (!bound) {
    return false;
  }
  const normalizedBoundDomain = bound.domainCode.trim().toUpperCase();
  const normalizedTenantDomain = (tenantDomainCode ?? "").trim().toUpperCase();
  if (normalizedBoundDomain.length === 0 || normalizedTenantDomain.length === 0) {
    return false;
  }
  return normalizedBoundDomain === normalizedTenantDomain;
}

export function saveBoundTerminal(binding: BoundPosTerminal): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  const normalized: BoundPosTerminal = {
    domainCode: binding.domainCode.trim().toUpperCase(),
    terminalId: binding.terminalId.trim(),
    terminalName: binding.terminalName.trim() || "Counter Terminal",
    branchId: binding.branchId,
    branchName: binding.branchName.trim() || "Main Branch",
    cashDrawerId: binding.cashDrawerId,
    cashDrawerName: binding.cashDrawerName.trim() || "Counter Drawer",
    boundAt: binding.boundAt,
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
