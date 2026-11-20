import type { Request } from "express";
import type { AuthenticatedPrincipal } from "../domain/tenant-context.js";

export interface RequestWithContext extends Request {
  requestId?: string;
  principal?: AuthenticatedPrincipal;
}
