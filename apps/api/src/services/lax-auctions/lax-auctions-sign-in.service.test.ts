import { describe, expect, it, vi } from "vitest";
import { LaxAuctionsSignInService } from "./lax-auctions-sign-in.service.js";

const FROM = new Date("2027-01-11T00:00:00Z");
const AFTER = new Date("2027-01-11T09:30:00Z");
const SUBJECT = "subject-1";

function build(options: { from?: Date | null; recordable?: boolean; now?: Date } = {}) {
  const isRecordable = vi.fn().mockResolvedValue(options.recordable ?? true);
  const recordSignIn = vi.fn().mockResolvedValue(undefined);
  const service = new LaxAuctionsSignInService(
    options.from === undefined ? FROM : options.from,
    { isRecordable },
    { recordSignIn },
    () => options.now ?? AFTER,
  );
  return { service, isRecordable, recordSignIn };
}

describe("LaxAuctionsSignInService", () => {
  it("records the sign-in with Bid's own clock", async () => {
    const { service, recordSignIn } = build();
    await service.recordSignIn(SUBJECT);
    expect(recordSignIn).toHaveBeenCalledExactlyOnceWith(SUBJECT, AFTER);
  });

  it("records nothing until a start date is set, without reading the subject", async () => {
    const { service, recordSignIn, isRecordable } = build({ from: null });
    await service.recordSignIn(SUBJECT);
    expect(recordSignIn).not.toHaveBeenCalled();
    expect(isRecordable).not.toHaveBeenCalled();
  });

  it("records nothing before the start date", async () => {
    const { service, recordSignIn } = build({ now: new Date("2027-01-10T23:59:59Z") });
    await service.recordSignIn(SUBJECT);
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("records from the start date itself", async () => {
    const { service, recordSignIn } = build({ now: FROM });
    await service.recordSignIn(SUBJECT);
    expect(recordSignIn).toHaveBeenCalledWith(SUBJECT, FROM);
  });

  it("ignores a subject that is unknown, staff or retired by a merge", async () => {
    const { service, recordSignIn } = build({ recordable: false });
    await expect(service.recordSignIn(SUBJECT)).resolves.toBeUndefined();
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("repeats safely: each call passes its own time to the idempotent repository", async () => {
    const { service, recordSignIn } = build();
    await Promise.all([service.recordSignIn(SUBJECT), service.recordSignIn(SUBJECT)]);
    expect(recordSignIn).toHaveBeenCalledTimes(2);
  });

  it("lets a repository failure reach the caller", async () => {
    const { service, recordSignIn } = build();
    recordSignIn.mockRejectedValue(new Error("db down"));
    await expect(service.recordSignIn(SUBJECT)).rejects.toThrow("db down");
  });
});
