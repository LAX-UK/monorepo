import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type {
  IZohoCutoverWorkerModes,
  ZohoCutoverWorkerModes,
} from "@auction/persistence/interfaces";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import { CUTOVER_WORKER_REPORT_EVERY_MS } from "../integrations/zoho/catalogue/migration/cutover-guard.js";
import { printGroupMirrorMode } from "./create-zoho-fulfilment-mirror.js";

type Modes = Pick<ZohoCutoverWorkerModes, "fulfilmentMode" | "groupMode" | "catalogueMode">;

/** The Zoho print modes this worker runs with, the print group mirror's as it is built. */
export function workerZohoPrintModes(
  env: Pick<
    WorkerEnv,
    "ZOHO_FULFILMENT_MIRROR_MODE" | "ZOHO_PRINT_GROUP_MIRROR_MODE" | "ZOHO_PRINT_CATALOGUE_MODE"
  >,
): Modes {
  return {
    fulfilmentMode: env.ZOHO_FULFILMENT_MIRROR_MODE,
    groupMode: printGroupMirrorMode(
      env.ZOHO_FULFILMENT_MIRROR_MODE,
      env.ZOHO_PRINT_GROUP_MIRROR_MODE,
    ),
    catalogueMode: env.ZOHO_PRINT_CATALOGUE_MODE,
  };
}

/**
 * Reports, from the loop that delivers the print group events, the Zoho print modes this worker
 * runs with, at most once a minute. The catalogue cut-over's scripts read these reports to check
 * the running system (design zoho-catalogue-master 4.3), never the operator's shell. A failed
 * report is logged and tried again a minute later; it never stops the loop. With no fresh report
 * the scripts refuse to write, so a reporter that fails is safe.
 */
export class CutoverModeReporter {
  private lastAt = Number.NEGATIVE_INFINITY;
  readonly instanceId: string;

  constructor(
    private readonly deps: {
      store: Pick<IZohoCutoverWorkerModes, "report">;
      modes: Modes;
      startedAt: Date;
      log: Pick<Logger, "warn">;
      instanceId?: string;
    },
  ) {
    this.instanceId = deps.instanceId ?? `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  }

  async beat(now: Date): Promise<void> {
    if (now.getTime() - this.lastAt < CUTOVER_WORKER_REPORT_EVERY_MS) return;
    this.lastAt = now.getTime();
    try {
      await this.deps.store.report({
        instanceId: this.instanceId,
        ...this.deps.modes,
        startedAt: this.deps.startedAt,
        seenAt: now,
      });
    } catch (error) {
      this.deps.log.warn({ err: error }, "zoho_cutover_modes_report_failed");
    }
  }
}
