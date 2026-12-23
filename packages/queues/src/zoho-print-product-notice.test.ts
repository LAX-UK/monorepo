import { describe, expect, it } from "vitest";
import { zohoPrintProductNoticeEventKey } from "./zoho-print-product-notice.js";

describe("zohoPrintProductNoticeEventKey", () => {
  it("is the same for the same record and modified time, so a retried delivery is one notice", () => {
    const routing = { recordId: "7001", modifiedTime: "2026-11-23T09:59:00.000Z" };
    expect(zohoPrintProductNoticeEventKey(routing)).toBe(
      zohoPrintProductNoticeEventKey({ ...routing }),
    );
  });

  it("differs by record and by modified time, so two saves in the same minute are two notices", () => {
    const base = { recordId: "7001", modifiedTime: "2026-11-23T09:59:00.000Z" };
    const key = zohoPrintProductNoticeEventKey(base);
    expect(zohoPrintProductNoticeEventKey({ ...base, recordId: "7002" })).not.toBe(key);
    expect(
      zohoPrintProductNoticeEventKey({ ...base, modifiedTime: "2026-11-23T09:59:20.000Z" }),
    ).not.toBe(key);
  });

  it("is a job id BullMQ accepts (no colon) under its own prefix", () => {
    const key = zohoPrintProductNoticeEventKey({
      recordId: "7001",
      modifiedTime: "2026-11-23T09:59:00.000Z",
    });
    expect(key).toMatch(/^zoho-print-[0-9a-f]{40}$/);
  });
});
