import { Global, Module } from "@nestjs/common";
import { AUTH_SESSION_VERIFIER_PORT } from "../../common/application/auth-session-verifier.port.js";
import { PasswordHasherService } from "../../common/infrastructure/security/password-hasher.service.js";
import { TotpMfaService } from "../../common/infrastructure/security/totp-mfa.service.js";
import { AuditLogsModule } from "../audit-logs/audit-logs.module.js";
import { CashManagementModule } from "../cash-management/cash-management.module.js";
import { AuthService } from "./application/auth.service.js";
import { AUTH_REPOSITORY_PORT } from "./domain/auth.repository.js";
import { AuthSessionVerifierAdapter } from "./infrastructure/auth-session-verifier.adapter.js";
import { PrismaAuthRepository } from "./infrastructure/prisma-auth.repository.js";
import { AuthController } from "./presentation/auth.controller.js";

@Global()
@Module({
  imports: [AuditLogsModule, CashManagementModule],
  controllers: [AuthController],
  providers: [
    PasswordHasherService,
    TotpMfaService,
    PrismaAuthRepository,
    { provide: AUTH_REPOSITORY_PORT, useExisting: PrismaAuthRepository },
    AuthSessionVerifierAdapter,
    { provide: AUTH_SESSION_VERIFIER_PORT, useExisting: AuthSessionVerifierAdapter },
    AuthService,
  ],
  exports: [
    AUTH_SESSION_VERIFIER_PORT,
    AuthSessionVerifierAdapter,
    AuthService,
    PasswordHasherService,
    TotpMfaService,
  ],
})
export class AuthModule {}
