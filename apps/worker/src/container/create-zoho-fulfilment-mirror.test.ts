import { describe, expect, it } from "vitest";
import { printGroupMirrorMode } from "./create-zoho-fulfilment-mirror.js";
import { workerZohoPrintModes } from "./cutover-mode-reporter.js";

describe("the print group mirror's shadow (ZOHO_PRINT_GROUP_MIRROR_MODE)", () => {
  it("follows the fulfilment mirror unless put in shadow, and never turns a mirror on", () => {
    expect(printGroupMirrorMode("live", "follow")).toBe("live");
    expect(printGroupMirrorMode("live", "dry_run")).toBe("shadow");
    expect(printGroupMirrorMode("dry_run", "dry_run")).toBe("dry_run");
    expect(printGroupMirrorMode("off", "dry_run")).toBe("off");
  });

  it("reports the modes the worker runs with, the group mirror's as it is built", () => {
    expect(
      workerZohoPrintModes({
        ZOHO_FULFILMENT_MIRROR_MODE: "live",
        ZOHO_PRINT_GROUP_MIRROR_MODE: "dry_run",
        ZOHO_PRINT_CATALOGUE_MODE: "off",
      }),
    ).toEqual({ fulfilmentMode: "live", groupMode: "shadow", catalogueMode: "off" });
    expect(
      workerZohoPrintModes({
        ZOHO_FULFILMENT_MIRROR_MODE: "off",
        ZOHO_PRINT_GROUP_MIRROR_MODE: "follow",
        ZOHO_PRINT_CATALOGUE_MODE: "dry_run",
      }),
    ).toEqual({ fulfilmentMode: "off", groupMode: "off", catalogueMode: "dry_run" });
  });
});
