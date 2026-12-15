import { assertSafeTestDatabaseEnvironment } from "../src/common/infrastructure/config/database-target-guard.js";

/**
 * Vitest `globalSetup` preflight gate for all integration test suites.
 * Fails before any test file is imported or any database pool is created
 * if targets do not strictly match isolated local `*_test` databases.
 */
export default function setupIntegrationDatabaseGuard(): void {
  assertSafeTestDatabaseEnvironment(process.env, {
    context: "Vitest integration suite",
    expectedPlatformDbName: "duwunstar_platform_test",
    expectedBusinessDbName: "duwunstar_test",
    rejectUnsafeDirectUrls: true,
  });
}
