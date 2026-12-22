import type { Logger } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IMarketingConsentRecordPurgeRepository } from "../interfaces/marketing-consent-record-purge.repository.js";
import { purgeStaleMarketingConsentRecords } from "./purge-stale-marketing-consent-records.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("purgeStaleMarketingConsentRecords", () => {
  it("deletes records captured more than 90 days ago and reports the count", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-25T00:00:00.000Z"));
    const purgeCapturedBefore = vi.fn().mockResolvedValue(3);
    const info = vi.fn();

    await expect(
      purgeStaleMarketingConsentRecords({
        marketingConsentRecordPurgeRepo: {
          purgeCapturedBefore,
        } as IMarketingConsentRecordPurgeRepository,
        log: { info } as unknown as Logger,
      }),
    ).resolves.toBe(3);

    expect(purgeCapturedBefore).toHaveBeenCalledWith(new Date("2026-04-26T00:00:00.000Z"));
    expect(info).toHaveBeenCalledWith(
      { count: 3, capturedBefore: new Date("2026-04-26T00:00:00.000Z") },
      "purged stale marketing consent records",
    );
  });

  it("stays quiet when nothing is stale", async () => {
    const info = vi.fn();
    await expect(
      purgeStaleMarketingConsentRecords({
        marketingConsentRecordPurgeRepo: {
          purgeCapturedBefore: vi.fn().mockResolvedValue(0),
        } as IMarketingConsentRecordPurgeRepository,
        log: { info } as unknown as Logger,
      }),
    ).resolves.toBe(0);
    expect(info).not.toHaveBeenCalled();
  });
});
