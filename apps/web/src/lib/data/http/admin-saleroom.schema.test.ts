import { describe, expect, it } from "vitest";
import { adminSaleroomSessionSnapshotSchema } from "./admin-saleroom.schema";

const session = { id: "s1", saleId: "sale1", status: "live" };

describe("adminSaleroomSessionSnapshotSchema leftOpen", () => {
  it("reads the left-open field the API adds", () => {
    const snapshot = adminSaleroomSessionSnapshotSchema.parse({
      session,
      events: [],
      leftOpen: { idleHours: 3, saleEndTime: "2026-12-02T17:00:00.000Z" },
    });
    expect(snapshot.leftOpen).toEqual({ idleHours: 3, saleEndTime: "2026-12-02T17:00:00.000Z" });
  });

  it("is null when the room is not left open", () => {
    expect(
      adminSaleroomSessionSnapshotSchema.parse({ session, events: [], leftOpen: null }).leftOpen,
    ).toBeNull();
  });

  it("is null from an API that predates the field", () => {
    expect(adminSaleroomSessionSnapshotSchema.parse({ session, events: [] }).leftOpen).toBeNull();
  });

  it("is null when the field is malformed rather than showing a wrong banner", () => {
    const parse = (leftOpen: unknown) =>
      adminSaleroomSessionSnapshotSchema.parse({ session, events: [], leftOpen }).leftOpen;
    expect(parse({ idleHours: "soon", saleEndTime: "2026-12-02T17:00:00.000Z" })).toBeNull();
    expect(parse({ idleHours: 3 })).toBeNull();
  });
});
