import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type {
  AttachmentRepositoryPort,
  FileAttachmentRecord,
} from "../domain/attachment.repository.js";
import { LocalStorageAdapter } from "../infrastructure/local-storage.adapter.js";
import { AttachmentsService } from "./attachments.service.js";

const MINIMAL_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

function makePrincipal(): StaffTenantContext {
  return {
    actorId: "01930000-0000-7000-8000-000000000001",
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "01930000-0000-7000-8000-000000000999",
    membershipId: "01930000-0000-7000-8000-000000000002",
    permissions: ["invoices.finalize", "products.write"],
    allowedBranchIds: undefined,
    requestId: "req-attachment-test",
  };
}

function createHarness(
  storageDir: string,
  linkedBranchIdsByAttachment = new Map<string, string[]>(),
) {
  let committedRecords = new Map<string, FileAttachmentRecord>();
  let workingRecords: Map<string, FileAttachmentRecord> | null = null;
  let activeTxDepth = 0;

  const currentMap = () => workingRecords ?? committedRecords;

  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      workingRecords = new Map(committedRecords);
      activeTxDepth += 1;
      try {
        const result = await work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
        committedRecords = new Map(workingRecords);
        return result;
      } finally {
        activeTxDepth -= 1;
        workingRecords = null;
      }
    },
  };

  const repo: AttachmentRepositoryPort = {
    async createPending(input) {
      const record: FileAttachmentRecord = {
        ...input,
        status: "PENDING",
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      };
      currentMap().set(`${input.tenantId}:${input.id}`, record);
      return record;
    },
    async findById(tenantId, attachmentId) {
      return currentMap().get(`${tenantId}:${attachmentId}`) ?? null;
    },
    async findByIdForUpdate(tenantId, attachmentId) {
      return currentMap().get(`${tenantId}:${attachmentId}`) ?? null;
    },
    async updateStatus(tenantId, attachmentId, status, actualByteSize, objectKey) {
      const key = `${tenantId}:${attachmentId}`;
      const existing = currentMap().get(key);
      if (!existing) {
        throw new Error("Attachment missing in test store.");
      }
      const updated: FileAttachmentRecord = {
        ...existing,
        status,
        byteSize: actualByteSize ?? existing.byteSize,
        objectKey: objectKey ?? existing.objectKey,
      };
      currentMap().set(key, updated);
      return updated;
    },
    async findLinkedBranchIds(_tenantId, attachmentId) {
      return linkedBranchIdsByAttachment.get(attachmentId) ?? [];
    },
  };

  const storage = new LocalStorageAdapter({
    NODE_ENV: "test",
    LOCAL_STORAGE_DIR: storageDir,
  });

  const auditLogs = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const service = new AttachmentsService(unitOfWork, repo, storage, auditLogs);

  return {
    service,
    storage,
    getCommitted: (tenantId: string, id: string) => committedRecords.get(`${tenantId}:${id}`),
    isInsideTx: () => activeTxDepth > 0,
  };
}

describe("AttachmentsService", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
    tempDirs.length = 0;
  });

  it("commits FAILED status before throwing ValidationDomainError and does not hold DB tx during storage I/O", async () => {
    const dir = await mkdtemp(join(tmpdir(), "att-fail-"));
    tempDirs.push(dir);
    const { service, storage, getCommitted, isInsideTx } = createHarness(dir);
    const principal = makePrincipal();

    const headSpy = vi.spyOn(storage, "headObject").mockImplementation(async (objectKey) => {
      expect(isInsideTx()).toBe(false);
      return LocalStorageAdapter.prototype.headObject.call(storage, objectKey);
    });
    const readHeadSpy = vi
      .spyOn(storage, "readObjectHead")
      .mockImplementation(async (objectKey, maxBytes) => {
        expect(isInsideTx()).toBe(false);
        return LocalStorageAdapter.prototype.readObjectHead.call(storage, objectKey, maxBytes);
      });

    const presigned = await service.presignUpload(principal, {
      purpose: "RECEIPT",
      filename: "spoof.png",
      mimeType: "image/png",
      byteSize: 256,
    });

    expect(getCommitted(principal.tenantId, presigned.attachment.id)?.objectKey).toContain(
      `tenants/${principal.tenantId}/pending/receipts/`,
    );

    await storage.handleSignedUpload({
      token: presigned.upload.fields["token"]!,
      contentType: "image/png",
      body: Buffer.from("<svg><script>alert(1)</script></svg>"),
    });

    await expect(service.confirmUpload(principal, presigned.attachment.id)).rejects.toThrow(
      ValidationDomainError,
    );

    expect(headSpy).toHaveBeenCalledTimes(1);
    expect(readHeadSpy).toHaveBeenCalledTimes(1);
    const failedRecord = getCommitted(principal.tenantId, presigned.attachment.id);
    expect(failedRecord?.status).toBe("FAILED");

    // Rejected pending object is purged from storage on failure (AUD-P3-02)
    await expect(storage.headObject(failedRecord!.objectKey)).resolves.toMatchObject({
      exists: false,
    });

    await expect(service.confirmUpload(principal, presigned.attachment.id)).rejects.toThrow(
      /failed verification/i,
    );
  });

  it("promotes verified objects out of pending/ and rejects post-verify overwrites", async () => {
    const dir = await mkdtemp(join(tmpdir(), "att-promote-"));
    tempDirs.push(dir);
    const { service, storage, getCommitted } = createHarness(dir);
    const principal = makePrincipal();

    const presigned = await service.presignUpload(principal, {
      purpose: "RECEIPT",
      filename: "valid.png",
      mimeType: "image/png",
      byteSize: MINIMAL_PNG.length,
    });

    const pendingKey = getCommitted(principal.tenantId, presigned.attachment.id)!.objectKey;
    expect(pendingKey).toContain("/pending/receipts/");

    await storage.handleSignedUpload({
      token: presigned.upload.fields["token"]!,
      contentType: "image/png",
      body: MINIMAL_PNG,
    });

    // Duplicate upload to the same pending object key is rejected with ConflictDomainError (flag: "wx")
    await expect(
      storage.handleSignedUpload({
        token: presigned.upload.fields["token"]!,
        contentType: "image/png",
        body: Buffer.from("<svg>overwrite</svg>"),
      }),
    ).rejects.toThrow(ConflictDomainError);

    const confirmed = await service.confirmUpload(principal, presigned.attachment.id);
    expect(confirmed.status).toBe("VERIFIED");

    const record = getCommitted(principal.tenantId, presigned.attachment.id)!;
    expect(record.objectKey).toBe(
      `tenants/${principal.tenantId}/receipts/${presigned.attachment.id}-valid.png`,
    );

    // Even if the old pending token is replayed after promotion, it writes only to pending/ (never verified/)
    await storage.handleSignedUpload({
      token: presigned.upload.fields["token"]!,
      contentType: "image/png",
      body: Buffer.from("<svg>evil</svg>"),
    });
    const reconfirmed = await service.confirmUpload(principal, presigned.attachment.id);
    expect(reconfirmed.status).toBe("VERIFIED");

    // Verified object remains untouched
    const storedBytes = await readFile(join(dir, record.objectKey));
    expect(storedBytes.equals(MINIMAL_PNG)).toBe(true);
  });

  it("enforces branch scope on getDownloadUrl for linked and unlinked attachments (AUD-P2-02)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "att-branch-"));
    tempDirs.push(dir);
    const linkedBranches = new Map<string, string[]>();
    const { service, storage } = createHarness(dir, linkedBranches);
    const uploader = makePrincipal();

    const presigned = await service.presignUpload(uploader, {
      purpose: "RECEIPT",
      filename: "branch-b-receipt.png",
      mimeType: "image/png",
      byteSize: MINIMAL_PNG.length,
    });
    await storage.handleSignedUpload({
      token: presigned.upload.fields["token"]!,
      contentType: "image/png",
      body: MINIMAL_PNG,
    });
    await service.confirmUpload(uploader, presigned.attachment.id);

    const branchACashier: StaffTenantContext = {
      actorId: "01930000-0000-7000-8000-000000000777",
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: uploader.tenantId,
      membershipId: "01930000-0000-7000-8000-000000000778",
      permissions: ["invoices.read"],
      allowedBranchIds: ["branch-a"],
      branchPermissions: { "branch-a": ["invoices.read"] },
      requestId: "req-branch-a",
    };

    // Unlinked attachment uploaded by someone else is denied to branch-scoped staff
    await expect(service.getDownloadUrl(branchACashier, presigned.attachment.id)).rejects.toThrow(
      ForbiddenDomainError,
    );

    // Attachment linked to branch-b is denied to branch-a staff
    linkedBranches.set(presigned.attachment.id, ["branch-b"]);
    await expect(
      service.getDownloadUrl(branchACashier, presigned.attachment.id),
    ).rejects.toMatchObject({ code: "BRANCH_ACCESS_DENIED", statusCode: 403 });

    // Attachment linked to branch-a is allowed to branch-a staff
    linkedBranches.set(presigned.attachment.id, ["branch-a"]);
    const allowed = await service.getDownloadUrl(branchACashier, presigned.attachment.id);
    expect(allowed.downloadUrl).toContain("/api/v1/attachments/local/download");
  });
});
