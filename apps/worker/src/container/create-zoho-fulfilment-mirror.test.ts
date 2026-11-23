import { describe, expect, it } from "vitest";
import { groupMirrorWritesToZoho } from "./create-zoho-catalogue-migration.js";
import { printGroupMirrorMode } from "./create-zoho-fulfilment-mirror.js";

describe("the print group mirror's shadow (ZOHO_PRINT_GROUP_MIRROR_MODE)", () => {
  it("follows the fulfilment mirror unless put in shadow, and never turns a mirror on", () => {
    expect(printGroupMirrorMode("live", "follow")).toBe("live");
    expect(printGroupMirrorMode("live", "dry_run")).toBe("dry_run");
    expect(printGroupMirrorMode("dry_run", "dry_run")).toBe("dry_run");
    expect(printGroupMirrorMode("off", "dry_run")).toBe("off");
  });

  it("tells the migration's apply whether the group mirror still writes to Zoho", () => {
    expect(
      groupMirrorWritesToZoho({
        ZOHO_FULFILMENT_MIRROR_MODE: "live",
        ZOHO_PRINT_GROUP_MIRROR_MODE: "follow",
      }),
    ).toBe(true);
    expect(
      groupMirrorWritesToZoho({
        ZOHO_FULFILMENT_MIRROR_MODE: "live",
        ZOHO_PRINT_GROUP_MIRROR_MODE: "dry_run",
      }),
    ).toBe(false);
    expect(
      groupMirrorWritesToZoho({
        ZOHO_FULFILMENT_MIRROR_MODE: "off",
        ZOHO_PRINT_GROUP_MIRROR_MODE: "follow",
      }),
    ).toBe(false);
  });
});
