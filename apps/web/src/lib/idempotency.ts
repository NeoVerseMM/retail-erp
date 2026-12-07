import { generateSafeUuid } from "@retail-erp/shared-utils";

/**
 * Reuses an Idempotency-Key across retries while the serialized payload is unchanged,
 * and mints a fresh key when the payload changes or after `clear(scope)` on success.
 */
export class PayloadIdempotencyTracker {
  private readonly entries = new Map<
    string,
    { readonly signature: string; readonly key: string }
  >();

  getKey(scope: string, payload: unknown, createKey: () => string = generateSafeUuid): string {
    const signature = JSON.stringify(payload) ?? "";
    const existing = this.entries.get(scope);
    if (existing && existing.signature === signature) {
      return existing.key;
    }
    const key = createKey();
    this.entries.set(scope, { signature, key });
    return key;
  }

  clear(scope?: string): void {
    if (scope === undefined) {
      this.entries.clear();
      return;
    }
    this.entries.delete(scope);
  }

  reset(scope?: string): void {
    this.clear(scope);
  }
}
