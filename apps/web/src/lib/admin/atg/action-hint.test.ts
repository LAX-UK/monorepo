import type { AtgSaleSyncView } from "@auction/types";
import { describe, expect, it } from "vitest";
import { actionHint } from "./action-hint";

const view = (over: Partial<AtgSaleSyncView>) =>
  ({
    sellingPlatform: "atg",
    remoteStatus: "published",
    saleCancelled: false,
    linked: true,
    approvedAt: null,
    ...over,
  }) as AtgSaleSyncView;

describe("actionHint", () => {
  it("says where the sale stands at each stage", () => {
    expect(actionHint(view({ sellingPlatform: "lax" }))).toMatch(/Published on lax\.bid/);
    expect(actionHint(view({ remoteStatus: "closed" }))).toMatch(/auction is closed/);
    expect(actionHint(view({ linked: false, remoteStatus: null }))).toMatch(/Pushing creates/);
    expect(actionHint(view({}))).toMatch(/^Live on ATG/);
    expect(
      actionHint(view({ remoteStatus: "created", approvedAt: "2026-11-28T09:00:00Z" })),
    ).toMatch(/approved by ATG staff/);
    expect(actionHint(view({ remoteStatus: "created" }))).toMatch(/awaiting ATG approval/);
  });

  it("explains a cancelled sale, linked or not", () => {
    expect(actionHint(view({ saleCancelled: true }))).toMatch(/Close the ATG auction/);
    expect(actionHint(view({ saleCancelled: true, linked: false, remoteStatus: null }))).toMatch(
      /can't be sent to ATG/,
    );
  });
});
