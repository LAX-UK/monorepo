import type { ZohoCutoverWorkerModes } from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import { CUTOVER_WORKER_FRESH_MS, cutoverGuard, cutoverGuardRefusal } from "./cutover-guard.js";

const NOW = new Date("2026-11-23T10:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

function worker(overrides: Partial<ZohoCutoverWorkerModes> = {}): ZohoCutoverWorkerModes {
  return {
    instanceId: "worker-a",
    fulfilmentMode: "live",
    groupMode: "shadow",
    catalogueMode: "off",
    startedAt: ago(60 * 60_000),
    seenAt: ago(30_000),
    ...overrides,
  };
}

describe("cutoverGuardRefusal (the running system, never the script's shell)", () => {
  it("refuses both writes when no running worker has reported recently", () => {
    for (const step of ["migrate_apply", "revert_apply"] as const) {
      expect(cutoverGuardRefusal(step, [], NOW)).toMatch(/No running worker has reported/);
      expect(
        cutoverGuardRefusal(step, [worker({ seenAt: ago(CUTOVER_WORKER_FRESH_MS + 1) })], NOW),
      ).toMatch(/No running worker has reported/);
    }
  });

  it("allows the apply only when every running worker's group mirror is in the shadow", () => {
    expect(cutoverGuardRefusal("migrate_apply", [worker()], NOW)).toBeNull();
    // A worker whose group mirror is off or in dry_run is not the shadow: the fulfilment mirror
    // is not live, so the cut-over's settings are not in place.
    for (const groupMode of ["live", "off", "dry_run"] as const) {
      expect(cutoverGuardRefusal("migrate_apply", [worker({ groupMode })], NOW)).toMatch(
        /not in the cut-over's shadow/,
      );
    }
    // One instance restarted into the shadow while the old one still reports: refused until the
    // old one drops out of the window.
    const refusal = cutoverGuardRefusal(
      "migrate_apply",
      [worker(), worker({ instanceId: "worker-old", groupMode: "live", seenAt: ago(90_000) })],
      NOW,
    );
    expect(refusal).toMatch(/worker-old/);
    expect(
      cutoverGuardRefusal(
        "migrate_apply",
        [
          worker(),
          worker({
            instanceId: "worker-old",
            groupMode: "live",
            seenAt: ago(CUTOVER_WORKER_FRESH_MS + 1),
          }),
        ],
        NOW,
      ),
    ).toBeNull();
  });

  it("allows the revert only with the group mirror live again and the inbound print sync not live", () => {
    expect(cutoverGuardRefusal("revert_apply", [worker({ groupMode: "live" })], NOW)).toBeNull();
    expect(cutoverGuardRefusal("revert_apply", [worker()], NOW)).toMatch(/not live/);
    expect(
      cutoverGuardRefusal(
        "revert_apply",
        [worker({ groupMode: "live", catalogueMode: "live" })],
        NOW,
      ),
    ).toMatch(/ZOHO_PRINT_CATALOGUE_MODE=off/);
  });

  it("reads the reports from the window before now", async () => {
    const asked: Date[] = [];
    const guard = cutoverGuard(
      {
        seenSince: async (since) => {
          asked.push(since);
          return [worker()];
        },
      },
      () => NOW,
    );
    expect(await guard("migrate_apply")).toBeNull();
    expect(await guard("revert_apply")).toMatch(/not live/);
    expect(asked[0]).toEqual(ago(CUTOVER_WORKER_FRESH_MS));
  });
});
