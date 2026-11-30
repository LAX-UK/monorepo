import type { PrintCatalogueMaster } from "@auction/artwork-register-contracts";
import type { ZohoCutoverWorkerModes } from "@auction/persistence/interfaces";
import { CUTOVER_WORKER_FRESH_MS } from "./cutover-guard.js";

/**
 * The cut-over step about to be taken (design 4.3), each with the flags the running system must
 * already have:
 *
 * - `7` (unfreeze in Zoho): step 3 done on both apps. shop-api on `PRINT_CATALOGUE_MASTER=zoho`,
 *   every worker's group mirror in the shadow, and the inbound sync not live yet.
 * - `9` (canary): as for 7, and the inbound sync in `dry_run` on every worker (step 8).
 * - `10` (live for all): as for 7, and the inbound sync `live` on every worker (step 9).
 */
export const CUTOVER_PREFLIGHT_STEPS = ["7", "9", "10"] as const;
export type CutoverPreflightStep = (typeof CUTOVER_PREFLIGHT_STEPS)[number];

export type CutoverPreflightProblem = {
  code:
    | "no_worker_reporting"
    | "shop_api_unreadable"
    | "flags_out_of_order"
    | "shop_api_still_lax"
    | "group_mirror_not_shadowed"
    | "catalogue_live_too_early"
    | "catalogue_not_dry_run"
    | "catalogue_not_live";
  message: string;
};

export type CutoverPreflightReport = {
  ok: boolean;
  beforeStep: CutoverPreflightStep;
  /** shop-api's running `PRINT_CATALOGUE_MASTER`, or null when it could not be read. */
  printCatalogueMaster: PrintCatalogueMaster | null;
  /** shop-api's flag comes from one instance: the preflight only holds after its rollout. */
  shopApiNote: string;
  /** The workers that reported their modes in the last 5 minutes. */
  workers: {
    instanceId: string;
    groupMode: string;
    fulfilmentMode: string;
    catalogueMode: string;
    seenAt: string;
  }[];
  problems: CutoverPreflightProblem[];
};

const describe = (w: ZohoCutoverWorkerModes) =>
  `${w.instanceId} (group mirror ${w.groupMode}, catalogue ${w.catalogueMode})`;

/**
 * Checks the flag order of the cut-over on both apps, from the running system only: what the
 * running workers reported (`zoho_catalogue_cutover_worker`) and what the running shop-api answers
 * (`printCatalogueMaster`, null when it could not be read). Never the shell's environment. Reads
 * only; it changes nothing in LAX or Zoho.
 *
 * Whatever the step, the worker's inbound sync `live` while shop-api is still on `lax` is reported
 * as `flags_out_of_order`: shop-api refuses every live apply, so nothing is written and the
 * catalogue watermark stays where it is until shop-api is switched (finish step 3).
 */
export function cutoverPreflight(input: {
  beforeStep: CutoverPreflightStep;
  workers: readonly ZohoCutoverWorkerModes[];
  printCatalogueMaster: PrintCatalogueMaster | null;
  now: Date;
}): CutoverPreflightReport {
  const { beforeStep, printCatalogueMaster } = input;
  const since = input.now.getTime() - CUTOVER_WORKER_FRESH_MS;
  const running = input.workers.filter((w) => w.seenAt.getTime() >= since);
  const problems: CutoverPreflightProblem[] = [];
  const freshMinutes = CUTOVER_WORKER_FRESH_MS / 60_000;

  if (running.length === 0) {
    problems.push({
      code: "no_worker_reporting",
      message: `No running worker has reported its Zoho print modes in the last ${freshMinutes} minutes: start (or restart) the worker and run this again`,
    });
  }
  if (printCatalogueMaster === null) {
    problems.push({
      code: "shop_api_unreadable",
      message:
        "shop-api did not answer which side masters the print catalogue: check SHOP_API_INVENTORY_BASE_URL and the inventory machine credential, and that shop-api runs this version",
    });
  }

  const live = running.filter((w) => w.catalogueMode === "live");
  if (printCatalogueMaster === "lax" && live.length > 0) {
    problems.push({
      code: "flags_out_of_order",
      message: `Flags out of order: the inbound print sync is live on ${live.map(describe).join("; ")} while shop-api is still on PRINT_CATALOGUE_MASTER=lax. Nothing is applied and the catalogue watermark holds until shop-api is switched: set PRINT_CATALOGUE_MASTER=zoho on shop-api and restart it (finish step 3), or set ZOHO_PRINT_CATALOGUE_MODE back to dry_run`,
    });
  } else if (printCatalogueMaster === "lax") {
    problems.push({
      code: "shop_api_still_lax",
      message:
        "shop-api still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax): set PRINT_CATALOGUE_MASTER=zoho on shop-api and restart it (step 3)",
    });
  }

  const notShadowed = running.filter((w) => w.groupMode !== "shadow");
  if (notShadowed.length > 0) {
    problems.push({
      code: "group_mirror_not_shadowed",
      message: `The print group mirror is not in the shadow on ${notShadowed.map(describe).join("; ")}: set ZOHO_FULFILMENT_MIRROR_MODE=live and ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run on the worker and restart it (step 3; an old instance drops out ${freshMinutes} minutes after it stops)`,
    });
  }

  if (beforeStep === "7" && live.length > 0) {
    problems.push({
      code: "catalogue_live_too_early",
      message: `The inbound print sync is already live on ${live.map(describe).join("; ")}: live is step 9; set ZOHO_PRINT_CATALOGUE_MODE=dry_run (or off) until then`,
    });
  }
  if (beforeStep === "9") {
    const notDryRun = running.filter((w) => w.catalogueMode !== "dry_run");
    if (notDryRun.length > 0) {
      problems.push({
        code: "catalogue_not_dry_run",
        message: `The inbound print sync is not in dry_run on ${notDryRun.map(describe).join("; ")}: step 8 runs it as a dry run before the canary`,
      });
    }
  }
  if (beforeStep === "10") {
    const notLive = running.filter((w) => w.catalogueMode !== "live");
    if (notLive.length > 0) {
      problems.push({
        code: "catalogue_not_live",
        message: `The inbound print sync is not live on ${notLive.map(describe).join("; ")}: step 10 clears the canary's allow-list of a live sync (step 9)`,
      });
    }
  }

  return {
    ok: problems.length === 0,
    beforeStep,
    printCatalogueMaster,
    shopApiNote: SHOP_API_ONE_INSTANCE_NOTE,
    workers: running.map((w) => ({
      instanceId: w.instanceId,
      groupMode: w.groupMode,
      fulfilmentMode: w.fulfilmentMode,
      catalogueMode: w.catalogueMode,
      seenAt: w.seenAt.toISOString(),
    })),
    problems,
  };
}

/**
 * The route answers from whichever shop-api instance takes the request; during a rolling deploy
 * another may still run the old flag. The workers are covered per instance.
 */
export const SHOP_API_ONE_INSTANCE_NOTE =
  "shop-api's flag was read from one instance: run this after shop-api's rollout has finished, so every instance runs the same flag";

/** `[--before-step 7|9|10]` for `zoho:catalogue-cutover-preflight`; step 7 by default. */
export function parseCutoverPreflightArgs(argv: readonly string[]): {
  beforeStep: CutoverPreflightStep;
} {
  const usage = "usage: zoho:catalogue-cutover-preflight [--before-step 7|9|10]";
  let beforeStep: CutoverPreflightStep = "7";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg === "--") continue;
    const value = argv[i + 1];
    if (
      arg === "--before-step" &&
      (CUTOVER_PREFLIGHT_STEPS as readonly string[]).includes(value ?? "")
    ) {
      beforeStep = value as CutoverPreflightStep;
      i += 1;
    } else throw new Error(`unknown or incomplete option: ${arg}\n${usage}`);
  }
  return { beforeStep };
}
