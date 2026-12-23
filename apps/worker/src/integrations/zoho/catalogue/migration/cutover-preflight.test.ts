import type { ZohoCutoverWorkerModes } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import {
  SHOP_API_ONE_INSTANCE_NOTE,
  cutoverPreflight,
  parseCutoverPreflightArgs,
} from "./cutover-preflight.js";

const NOW = new Date("2026-11-24T10:00:00.000Z");

function worker(overrides: Partial<ZohoCutoverWorkerModes> = {}): ZohoCutoverWorkerModes {
  return {
    instanceId: "worker-a",
    fulfilmentMode: "live",
    groupMode: "shadow",
    catalogueMode: "off",
    startedAt: new Date(NOW.getTime() - 3_600_000),
    seenAt: new Date(NOW.getTime() - 30_000),
    ...overrides,
  };
}

const codes = (r: ReturnType<typeof cutoverPreflight>) => r.problems.map((p) => p.code);

describe("cutoverPreflight", () => {
  it("passes before step 7 once step 3 is done on both apps", () => {
    const report = cutoverPreflight({
      beforeStep: "7",
      workers: [worker(), worker({ instanceId: "worker-b", catalogueMode: "dry_run" })],
      printCatalogueMaster: "zoho",
      now: NOW,
    });
    expect(report).toMatchObject({ ok: true, problems: [], printCatalogueMaster: "zoho" });
    expect(report.workers.map((w) => w.instanceId)).toEqual(["worker-a", "worker-b"]);
  });

  it("reminds the operator that shop-api's flag was read from one instance", () => {
    const report = cutoverPreflight({
      beforeStep: "7",
      workers: [worker()],
      printCatalogueMaster: "zoho",
      now: NOW,
    });
    expect(report.shopApiNote).toBe(SHOP_API_ONE_INSTANCE_NOTE);
    expect(report.shopApiNote).toMatch(/after shop-api's rollout has finished/);
  });

  it("names the misorder: the worker live while shop-api is still on lax", () => {
    const report = cutoverPreflight({
      beforeStep: "7",
      workers: [worker({ catalogueMode: "live" })],
      printCatalogueMaster: "lax",
      now: NOW,
    });
    expect(report.ok).toBe(false);
    expect(codes(report)).toEqual(["flags_out_of_order", "catalogue_live_too_early"]);
    expect(report.problems[0]?.message).toMatch(/PRINT_CATALOGUE_MASTER=zoho on shop-api/);
  });

  it("refuses shop-api still on lax, or a group mirror not shadowed, before step 7", () => {
    const report = cutoverPreflight({
      beforeStep: "7",
      workers: [worker({ groupMode: "live" })],
      printCatalogueMaster: "lax",
      now: NOW,
    });
    expect(codes(report)).toEqual(["shop_api_still_lax", "group_mirror_not_shadowed"]);
  });

  it("refuses when nothing proves the running system: no worker reporting, shop-api unread", () => {
    const stale = worker({ seenAt: new Date(NOW.getTime() - 10 * 60_000) });
    const report = cutoverPreflight({
      beforeStep: "7",
      workers: [stale],
      printCatalogueMaster: null,
      now: NOW,
    });
    expect(codes(report)).toEqual(["no_worker_reporting", "shop_api_unreadable"]);
    expect(report.workers).toEqual([]);
  });

  it("needs the sync in dry_run before step 9 and live before step 10", () => {
    const off = [worker({ catalogueMode: "off" })];
    expect(
      codes(
        cutoverPreflight({ beforeStep: "9", workers: off, printCatalogueMaster: "zoho", now: NOW }),
      ),
    ).toEqual(["catalogue_not_dry_run"]);
    expect(
      cutoverPreflight({
        beforeStep: "9",
        workers: [worker({ catalogueMode: "dry_run" })],
        printCatalogueMaster: "zoho",
        now: NOW,
      }).ok,
    ).toBe(true);
    expect(
      codes(
        cutoverPreflight({
          beforeStep: "10",
          workers: [worker({ catalogueMode: "dry_run" })],
          printCatalogueMaster: "zoho",
          now: NOW,
        }),
      ),
    ).toEqual(["catalogue_not_live"]);
    expect(
      cutoverPreflight({
        beforeStep: "10",
        workers: [worker({ catalogueMode: "live" })],
        printCatalogueMaster: "zoho",
        now: NOW,
      }).ok,
    ).toBe(true);
  });
});

describe("parseCutoverPreflightArgs", () => {
  it("checks before step 7 unless another step is named", () => {
    expect(parseCutoverPreflightArgs([])).toEqual({ beforeStep: "7" });
    expect(parseCutoverPreflightArgs(["--", "--before-step", "10"])).toEqual({ beforeStep: "10" });
    expect(() => parseCutoverPreflightArgs(["--before-step", "8"])).toThrow(/usage/);
    expect(() => parseCutoverPreflightArgs(["--apply"])).toThrow(/unknown or incomplete option/);
  });
});
