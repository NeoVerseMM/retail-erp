import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearBoundTerminal,
  isBoundTerminalForTenant,
  readBoundTerminal,
  saveBoundTerminal,
  type BoundPosTerminal,
} from "./pos-terminal-storage";

function createBoundTerminal(overrides: Partial<BoundPosTerminal> = {}): BoundPosTerminal {
  return {
    domainCode: "DUWUNSTAR",
    terminalId: "term-001",
    terminalName: "Front Counter 1",
    branchId: "branch-main",
    branchName: "Main Branch",
    cashDrawerId: "drawer-001",
    cashDrawerName: "Main Drawer",
    boundAt: "2026-12-06T10:00:00.000Z",
    ...overrides,
  };
}

describe("pos-terminal-storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("isBoundTerminalForTenant", () => {
    it("returns true when bound terminal domainCode matches active tenant domainCode", () => {
      const bound = createBoundTerminal({ domainCode: "DUWUNSTAR" });
      expect(isBoundTerminalForTenant(bound, "DUWUNSTAR")).toBe(true);
    });

    it("normalizes case and surrounding whitespace on both domain codes", () => {
      const bound = createBoundTerminal({ domainCode: "  duwunstar_live " });
      expect(isBoundTerminalForTenant(bound, " DUWUNSTAR_LIVE  ")).toBe(true);
      expect(isBoundTerminalForTenant(bound, "duwunstar_live")).toBe(true);
    });

    it("returns false when bound terminal belongs to a different tenant domainCode", () => {
      const tenantATerminal = createBoundTerminal({ domainCode: "DUWUNSTAR" });
      expect(isBoundTerminalForTenant(tenantATerminal, "DUWUNSTAR_DEMO")).toBe(false);
      expect(isBoundTerminalForTenant(tenantATerminal, "OTHER_SHOP")).toBe(false);
    });

    it("returns false when bound terminal or tenant domainCode is null, undefined, or blank", () => {
      const bound = createBoundTerminal({ domainCode: "DUWUNSTAR" });
      expect(isBoundTerminalForTenant(null, "DUWUNSTAR")).toBe(false);
      expect(isBoundTerminalForTenant(null, null)).toBe(false);
      expect(isBoundTerminalForTenant(bound, null)).toBe(false);
      expect(isBoundTerminalForTenant(bound, undefined)).toBe(false);
      expect(isBoundTerminalForTenant(bound, "")).toBe(false);
      expect(isBoundTerminalForTenant(bound, "   ")).toBe(false);

      const blankBound = createBoundTerminal({ domainCode: "   " });
      expect(isBoundTerminalForTenant(blankBound, "")).toBe(false);
      expect(isBoundTerminalForTenant(blankBound, "   ")).toBe(false);
    });
  });

  describe("localStorage persistence & legacy secret scrubbing", () => {
    it("saves, reads, normalizes, scrubs legacy deviceToken, and clears bound terminal", () => {
      const store = new Map<string, string>();
      const dispatchEvent = vi.fn();
      vi.stubGlobal("window", {
        localStorage: {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => {
            store.set(key, value);
          },
          removeItem: (key: string) => {
            store.delete(key);
          },
        },
        dispatchEvent,
      });

      const binding = createBoundTerminal({ domainCode: " duwunstar " });
      saveBoundTerminal(binding);
      expect(readBoundTerminal()?.domainCode).toBe("DUWUNSTAR");

      // Inject legacy plaintext deviceToken and verify readBoundTerminal scrubs it immediately
      store.set(
        "retail-erp:bound-pos-terminal",
        JSON.stringify({ ...binding, domainCode: "duwunstar", deviceToken: "legacy-secret" }),
      );
      const scrubbed = readBoundTerminal();
      expect(scrubbed?.domainCode).toBe("DUWUNSTAR");
      expect("deviceToken" in (scrubbed ?? {})).toBe(false);
      expect(store.get("retail-erp:bound-pos-terminal")).not.toContain("legacy-secret");

      clearBoundTerminal();
      expect(readBoundTerminal()).toBeNull();
    });
  });
});
