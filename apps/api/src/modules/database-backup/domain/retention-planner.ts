import {
  BackupError,
  type BackupEnvironment,
  type BackupManifest,
  validateBackupManifest,
} from "./backup.types.js";

export interface RetentionPolicyConfig {
  readonly dailyDays: number;
  readonly weeklyWeeks: number;
  readonly monthlyMonths: number;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicyConfig = {
  dailyDays: 14,
  weeklyWeeks: 8,
  monthlyMonths: 12,
};

export interface StoredBackupRecord {
  readonly manifestObjectKey: string;
  readonly rawManifest: unknown;
  readonly artifactExists: boolean;
  readonly artifactCorrupted?: boolean;
}

export interface RetentionDecision {
  readonly manifestObjectKey: string;
  readonly backupId: string | null;
  readonly storageObjectKey: string | null;
  readonly groupKey: string;
  readonly action: "RETAIN" | "DELETE_CANDIDATE" | "PROTECT_INVALID";
  readonly reason: string;
  readonly manifest: BackupManifest | null;
}

export interface RetentionPlanResult {
  readonly environment: BackupEnvironment;
  readonly evaluatedAtUtc: string;
  readonly policy: RetentionPolicyConfig;
  readonly dryRun: boolean;
  readonly totalInspected: number;
  readonly retained: readonly RetentionDecision[];
  readonly candidatesForDeletion: readonly RetentionDecision[];
  readonly protectedInvalid: readonly RetentionDecision[];
  readonly deletedObjectKeys: readonly string[];
}

export function parseRetentionPolicy(
  env: Readonly<Record<string, string | undefined>>,
): RetentionPolicyConfig {
  const parsePositive = (key: string, fallback: number): number => {
    const raw = (env[key] ?? "").trim();
    if (raw.length === 0) {
      return fallback;
    }
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 3650) {
      throw new BackupError(
        "BACKUP_RETENTION_UNSAFE",
        `${key} must be an integer between 1 and 3650 (got "${raw}").`,
      );
    }
    return parsed;
  };

  return {
    dailyDays: parsePositive("BACKUP_RETENTION_DAILY_DAYS", DEFAULT_RETENTION_POLICY.dailyDays),
    weeklyWeeks: parsePositive(
      "BACKUP_RETENTION_WEEKLY_WEEKS",
      DEFAULT_RETENTION_POLICY.weeklyWeeks,
    ),
    monthlyMonths: parsePositive(
      "BACKUP_RETENTION_MONTHLY_MONTHS",
      DEFAULT_RETENTION_POLICY.monthlyMonths,
    ),
  };
}

function formatUtcDayBucket(date: Date): string {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

function formatUtcMonthBucket(date: Date): string {
  return date.toISOString().slice(0, 7); // YYYY-MM
}

function formatUtcIsoWeekBucket(date: Date): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

/**
 * Evaluates GFS retention (daily / weekly / monthly) safely in dry-run mode by default.
 *
 * Non-negotiable safety invariants:
 * 1. Never deletes artifacts belonging to a different environment.
 * 2. Never deletes artifacts with missing/corrupt metadata or unverified status.
 * 3. Never deletes the most recent VERIFIED backup for any (environment, domain, dbKey).
 */
export function buildRetentionPlan(input: {
  readonly environment: BackupEnvironment;
  readonly records: readonly StoredBackupRecord[];
  readonly policy?: RetentionPolicyConfig;
  readonly now?: Date;
  readonly dryRun?: boolean;
}): RetentionPlanResult {
  const policy = input.policy ?? DEFAULT_RETENTION_POLICY;
  const now = input.now ?? new Date();
  const dryRun = input.dryRun ?? true;

  if (policy.dailyDays < 1 || policy.weeklyWeeks < 1 || policy.monthlyMonths < 1) {
    throw new BackupError(
      "BACKUP_RETENTION_UNSAFE",
      "Retention policy values (dailyDays, weeklyWeeks, monthlyMonths) must all be >= 1.",
    );
  }

  const retained: RetentionDecision[] = [];
  const candidatesForDeletion: RetentionDecision[] = [];
  const protectedInvalid: RetentionDecision[] = [];

  interface ValidVerifiedRecord {
    readonly manifestObjectKey: string;
    readonly manifest: BackupManifest;
    readonly createdAtMs: number;
    readonly groupKey: string;
  }

  const verifiedByGroup = new Map<string, ValidVerifiedRecord[]>();

  for (const record of input.records) {
    let manifest: BackupManifest;
    try {
      manifest = validateBackupManifest(record.rawManifest);
    } catch (error) {
      protectedInvalid.push({
        manifestObjectKey: record.manifestObjectKey,
        backupId: null,
        storageObjectKey: null,
        groupKey: "invalid",
        action: "PROTECT_INVALID",
        reason: `Protected from deletion: invalid or unreadable manifest (${error instanceof Error ? error.message : "unknown error"}).`,
        manifest: null,
      });
      continue;
    }

    const groupKey = `${manifest.environment}:${manifest.databaseDomain}:${manifest.dbKey}`;

    if (manifest.environment !== input.environment) {
      protectedInvalid.push({
        manifestObjectKey: record.manifestObjectKey,
        backupId: manifest.backupId,
        storageObjectKey: manifest.storageObjectKey,
        groupKey,
        action: "PROTECT_INVALID",
        reason: `Protected from deletion: belongs to environment "${manifest.environment}", not "${input.environment}".`,
        manifest,
      });
      continue;
    }

    if (
      manifest.verificationStatus !== "VERIFIED" ||
      manifest.backupStatus !== "COMPLETED" ||
      !record.artifactExists ||
      record.artifactCorrupted
    ) {
      protectedInvalid.push({
        manifestObjectKey: record.manifestObjectKey,
        backupId: manifest.backupId,
        storageObjectKey: manifest.storageObjectKey,
        groupKey,
        action: "PROTECT_INVALID",
        reason:
          "Protected from deletion: artifact is unverified, incomplete, missing, or corrupted (requires operator inspection).",
        manifest,
      });
      continue;
    }

    const createdAtMs = Date.parse(manifest.createdAtUtc);
    const list = verifiedByGroup.get(groupKey) ?? [];
    list.push({
      manifestObjectKey: record.manifestObjectKey,
      manifest,
      createdAtMs,
      groupKey,
    });
    verifiedByGroup.set(groupKey, list);
  }

  const dailyCutoffMs = now.getTime() - policy.dailyDays * 86_400_000;
  const weeklyCutoffMs = now.getTime() - policy.weeklyWeeks * 7 * 86_400_000;
  const monthlyCutoffMs = now.getTime() - policy.monthlyMonths * 31 * 86_400_000;

  for (const [groupKey, items] of verifiedByGroup.entries()) {
    // Newest first so bucket selection retains the latest verified recovery point per bucket.
    const sorted = [...items].sort((a, b) => b.createdAtMs - a.createdAtMs);
    const keptDays = new Set<string>();
    const keptWeeks = new Set<string>();
    const keptMonths = new Set<string>();

    for (let i = 0; i < sorted.length; i += 1) {
      const item = sorted[i];
      if (!item) {
        continue;
      }

      if (i === 0) {
        retained.push({
          manifestObjectKey: item.manifestObjectKey,
          backupId: item.manifest.backupId,
          storageObjectKey: item.manifest.storageObjectKey,
          groupKey,
          action: "RETAIN",
          reason: "Last verified recovery point for database (always protected).",
          manifest: item.manifest,
        });
        const dt = new Date(item.createdAtMs);
        keptDays.add(formatUtcDayBucket(dt));
        keptWeeks.add(formatUtcIsoWeekBucket(dt));
        keptMonths.add(formatUtcMonthBucket(dt));
        continue;
      }

      const dt = new Date(item.createdAtMs);
      const dayKey = formatUtcDayBucket(dt);
      const weekKey = formatUtcIsoWeekBucket(dt);
      const monthKey = formatUtcMonthBucket(dt);

      const reasons: string[] = [];
      if (item.createdAtMs >= dailyCutoffMs && !keptDays.has(dayKey)) {
        keptDays.add(dayKey);
        reasons.push(`daily(${dayKey})`);
      }
      if (item.createdAtMs >= weeklyCutoffMs && !keptWeeks.has(weekKey)) {
        keptWeeks.add(weekKey);
        reasons.push(`weekly(${weekKey})`);
      }
      if (item.createdAtMs >= monthlyCutoffMs && !keptMonths.has(monthKey)) {
        keptMonths.add(monthKey);
        reasons.push(`monthly(${monthKey})`);
      }

      if (reasons.length > 0) {
        retained.push({
          manifestObjectKey: item.manifestObjectKey,
          backupId: item.manifest.backupId,
          storageObjectKey: item.manifest.storageObjectKey,
          groupKey,
          action: "RETAIN",
          reason: `Matched retention window: ${reasons.join(", ")}.`,
          manifest: item.manifest,
        });
      } else {
        candidatesForDeletion.push({
          manifestObjectKey: item.manifestObjectKey,
          backupId: item.manifest.backupId,
          storageObjectKey: item.manifest.storageObjectKey,
          groupKey,
          action: "DELETE_CANDIDATE",
          reason: `Outside configured retention windows (daily=${policy.dailyDays}d, weekly=${policy.weeklyWeeks}w, monthly=${policy.monthlyMonths}m) and newer verified recovery points exist.`,
          manifest: item.manifest,
        });
      }
    }
  }

  return {
    environment: input.environment,
    evaluatedAtUtc: now.toISOString(),
    policy,
    dryRun,
    totalInspected: input.records.length,
    retained,
    candidatesForDeletion,
    protectedInvalid,
    deletedObjectKeys: [],
  };
}
