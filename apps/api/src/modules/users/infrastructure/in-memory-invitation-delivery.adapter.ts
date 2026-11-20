import { Injectable, Logger } from "@nestjs/common";
import type {
  DispatchStaffInvitationInput,
  InvitationDeliveryPort,
} from "../application/invitation-delivery.port.js";

/**
 * Baseline in-process invitation dispatcher for development and integration testing.
 * Never logs raw invitation tokens to stdout/stderr; test harnesses can inspect tokens
 * strictly when NODE_ENV === "test".
 */
@Injectable()
export class InMemoryInvitationDeliveryAdapter implements InvitationDeliveryPort {
  private readonly logger = new Logger(InMemoryInvitationDeliveryAdapter.name);
  private readonly testTokensByEmail = new Map<string, string>();

  async dispatchStaffInvitation(input: DispatchStaffInvitationInput): Promise<void> {
    if (process.env["NODE_ENV"] === "test") {
      this.testTokensByEmail.set(input.email.toLowerCase(), input.token);
    }

    const domainPart = input.email.split("@")[1] ?? "redacted";
    this.logger.log(
      `Dispatched staff invitation for tenant=${input.tenantId} targetDomain=${domainPart} expiresAt=${input.expiresAt.toISOString()}`,
    );
  }

  peekLatestTokenForTest(email: string): string | null {
    if (process.env["NODE_ENV"] !== "test") {
      return null;
    }
    return this.testTokensByEmail.get(email.toLowerCase()) ?? null;
  }
}
