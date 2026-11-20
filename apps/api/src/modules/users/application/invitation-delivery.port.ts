export interface DispatchStaffInvitationInput {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly email: string;
  readonly token: string;
  readonly expiresAt: Date;
}

export interface InvitationDeliveryPort {
  dispatchStaffInvitation(input: DispatchStaffInvitationInput): Promise<void>;
  peekLatestTokenForTest?(email: string): string | null;
}

export const INVITATION_DELIVERY_PORT = Symbol("INVITATION_DELIVERY_PORT");
