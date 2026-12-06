import { AuthzError, createExportProviders } from "@auction/exports/providers";
import type { IExportJobRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { EXPORT_DOWNLOAD_TTL_SEC, ExportFileStorage } from "./export-file-storage.js";
import { RedisExportProgressStore } from "./export-progress.store.js";
import { ExportService } from "./export.service.js";

const completedRow = {
  id: "exp-1",
  userId: "user-1",
  userRole: "staff",
  entityType: "lots",
  format: "csv",
  filters: {},
  status: "completed",
  s3Key: "exports/exp-1.csv",
  expiresAt: new Date(Date.now() + 3_600_000),
};

function setup() {
  const repo = { findByIdForUser: vi.fn().mockResolvedValue(completedRow) };
  const objectStorage = {
    createPresignedGet: vi.fn().mockResolvedValue({ url: "https://files.test/exp-1.csv" }),
  };
  const redis = { set: vi.fn(), get: vi.fn() };
  const service = new ExportService(
    repo as unknown as IExportJobRepository,
    new RedisExportProgressStore(redis as never),
    new ExportFileStorage(objectStorage as never),
    { add: vi.fn(), getJob: vi.fn() } as never,
    createExportProviders({} as never) as never,
    { syncMaxRows: 5000, staleProcessingMs: 1_800_000 },
  );
  return { service, objectStorage };
}

const download = (userStaffRoles: string[]) => ({
  userId: "user-1",
  userRole: "staff",
  userStaffRoles: userStaffRoles as never,
  exportId: "exp-1",
});

describe("export download", () => {
  it("hands out a link while the requester may still run the export", async () => {
    const { service } = setup();
    await expect(service.getDownloadUrl(download(["cataloguer"]))).resolves.toMatchObject({
      url: "https://files.test/exp-1.csv",
    });
  });

  it("refuses once the requester no longer holds the list's access rule", async () => {
    const { service, objectStorage } = setup();
    await expect(service.getDownloadUrl(download(["fulfilment"]))).rejects.toThrow(AuthzError);
    await expect(service.getDownloadUrl(download([]))).rejects.toThrow(AuthzError);
    expect(objectStorage.createPresignedGet).not.toHaveBeenCalled();
  });

  it("issues a link that lives for minutes, not a day", async () => {
    const { service, objectStorage } = setup();
    await service.getDownloadUrl(download(["cataloguer"]));
    expect(EXPORT_DOWNLOAD_TTL_SEC).toBe(300);
    expect(objectStorage.createPresignedGet).toHaveBeenCalledWith(
      expect.objectContaining({ expiresInSec: 300 }),
    );
  });
});
