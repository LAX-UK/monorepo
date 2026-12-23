import { describe, expect, it, vi } from "vitest";
import { CUTOVER_WORKER_REPORT_EVERY_MS } from "../integrations/zoho/catalogue/migration/cutover-guard.js";
import { CutoverModeReporter } from "./cutover-mode-reporter.js";

const T0 = new Date("2026-11-23T10:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

describe("CutoverModeReporter", () => {
  it("reports this worker's modes at once, then at most once a minute", async () => {
    const store = { report: vi.fn(async () => undefined) };
    const reporter = new CutoverModeReporter({
      store,
      modes: { fulfilmentMode: "live", groupMode: "shadow", catalogueMode: "off" },
      startedAt: T0,
      log: { warn: vi.fn() },
      instanceId: "worker-a",
    });
    await reporter.beat(at(0));
    await reporter.beat(at(1_500));
    await reporter.beat(at(CUTOVER_WORKER_REPORT_EVERY_MS));
    expect(store.report).toHaveBeenCalledTimes(2);
    expect(store.report).toHaveBeenLastCalledWith({
      instanceId: "worker-a",
      fulfilmentMode: "live",
      groupMode: "shadow",
      catalogueMode: "off",
      startedAt: T0,
      seenAt: at(CUTOVER_WORKER_REPORT_EVERY_MS),
    });
  });

  it("never stops the delivery loop when a report fails: it logs and tries again later", async () => {
    const store = { report: vi.fn(async () => Promise.reject(new Error("db down"))) };
    const log = { warn: vi.fn() };
    const reporter = new CutoverModeReporter({
      store,
      modes: { fulfilmentMode: "off", groupMode: "off", catalogueMode: "off" },
      startedAt: T0,
      log,
    });
    await expect(reporter.beat(at(0))).resolves.toBeUndefined();
    expect(log.warn).toHaveBeenCalledWith(expect.anything(), "zoho_cutover_modes_report_failed");
    await reporter.beat(at(CUTOVER_WORKER_REPORT_EVERY_MS));
    expect(store.report).toHaveBeenCalledTimes(2);
    expect(reporter.instanceId).toMatch(/:\d+:[0-9a-f]{8}$/);
  });
});
