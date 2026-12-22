import type { IMarketingConsentRecordRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { createBaseLogger } from "../../lib/logger.js";
import type { MarketingConsentRequest } from "../interfaces/marketing-consent-recorder.js";
import {
  type MarketingConsentCarryMode,
  MarketingConsentRecorder,
} from "./marketing-consent-recorder.service.js";

const action = { kind: "payment", id: "pay-1" } as const;
const chosenAt = new Date("2026-12-01T10:00:00Z");

const granted: MarketingConsentRequest = {
  ownRequest: true,
  marketingGranted: true,
  meta: { version: 1, chosenAt, marketingOffered: true },
  clickIds: { fbp: "fb.1.1.2", fbc: "fb.1.1.abc" },
};

function setup(mode: MarketingConsentCarryMode = "record") {
  const records = {
    upsert: vi.fn().mockResolvedValue({ revokedAt: null }),
    findByAction: vi.fn(),
    revokeAllFor: vi.fn().mockResolvedValue(2),
    revokeForAction: vi.fn().mockResolvedValue(true),
    markUsed: vi.fn(),
  } satisfies IMarketingConsentRecordRepository;
  const log = createBaseLogger({ LOG_LEVEL: "fatal", NODE_ENV: "test" });
  const warn = vi.spyOn(log, "warn");
  return { recorder: new MarketingConsentRecorder(records, mode, log), records, warn };
}

describe("MarketingConsentRecorder.record", () => {
  it("records the choice when marketing is granted and the cookie details are known", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", granted);
    expect(records.upsert).toHaveBeenCalledWith({
      subjectId: "user-1",
      action,
      consentVersion: 1,
      consentChosenAt: chosenAt,
      marketingOffered: true,
      fbp: "fb.1.1.2",
      fbc: "fb.1.1.abc",
    });
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("keeps null click ids when the browser sent none", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", { ...granted, clickIds: undefined });
    expect(records.upsert).toHaveBeenCalledWith(expect.objectContaining({ fbp: null, fbc: null }));
  });

  it.each([
    ["denied", { ...granted, marketingGranted: false, meta: undefined, clickIds: undefined }],
    ["not sent", { ownRequest: true, marketingGranted: false }],
  ])("revokes the action's record on a restart where marketing is %s", async (_label, request) => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", request);
    expect(records.revokeForAction).toHaveBeenCalledWith(action, "denied_on_restart");
    expect(records.upsert).not.toHaveBeenCalled();
  });

  it("writes nothing when the cookie timestamp is missing", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", {
      ...granted,
      meta: { version: 1, marketingOffered: true },
    });
    await recorder.record(action, "user-1", { ...granted, meta: undefined });
    expect(records.upsert).not.toHaveBeenCalled();
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("writes nothing for a staff request, grant or not", async () => {
    const { recorder, records } = setup();
    await recorder.record(action, "user-1", { ...granted, ownRequest: false });
    await recorder.record(action, "user-1", { ownRequest: false, marketingGranted: false });
    expect(records.upsert).not.toHaveBeenCalled();
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("writes and revokes nothing when the flag is off", async () => {
    const { recorder, records } = setup("off");
    await recorder.record(action, "user-1", granted);
    await recorder.record(action, "user-1", { ownRequest: true, marketingGranted: false });
    expect(records.upsert).not.toHaveBeenCalled();
    expect(records.revokeForAction).not.toHaveBeenCalled();
  });

  it("records under the send flag as well", async () => {
    const { recorder, records } = setup("send");
    await recorder.record(action, "user-1", granted);
    expect(records.upsert).toHaveBeenCalledTimes(1);
  });

  it("never throws, and logs the action kind without values", async () => {
    const { recorder, records, warn } = setup();
    records.upsert.mockRejectedValue(new Error("db down for user-1 fb.1.1.2"));
    await expect(recorder.record(action, "user-1", granted)).resolves.toBeUndefined();
    records.revokeForAction.mockRejectedValue(new Error("db down"));
    await expect(
      recorder.record(action, "user-1", { ownRequest: true, marketingGranted: false }),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    for (const call of warn.mock.calls) {
      expect(JSON.stringify(call)).not.toMatch(/user-1|fb\.1|db down/);
    }
  });
});

describe("MarketingConsentRecorder.revokeAllFor", () => {
  it("revokes every open record of the person", async () => {
    const { recorder, records } = setup();
    await expect(recorder.revokeAllFor("user-1", "withdrawn")).resolves.toBe(2);
    expect(records.revokeAllFor).toHaveBeenCalledWith("user-1", "withdrawn");
  });

  it("does nothing when the flag is off", async () => {
    const { recorder, records } = setup("off");
    await expect(recorder.revokeAllFor("user-1", "withdrawn")).resolves.toBe(0);
    expect(records.revokeAllFor).not.toHaveBeenCalled();
  });
});
