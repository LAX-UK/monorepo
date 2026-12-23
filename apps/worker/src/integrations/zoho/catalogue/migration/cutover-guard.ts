import type {
  IZohoCutoverWorkerModes,
  ZohoCutoverWorkerModes,
} from "@auction/persistence/interfaces";

/**
 * How often a running worker reports its Zoho print modes, and how long a report counts as the
 * running system. A worker that stopped reporting for longer is taken as gone; one that was
 * restarted into another mode is a new instance, and its old row ages out of the window.
 */
export const CUTOVER_WORKER_REPORT_EVERY_MS = 60_000;
export const CUTOVER_WORKER_FRESH_MS = 5 * 60_000;

/** Which cut-over write is asking: the migration's apply, or the revert's. */
export type CutoverGuardStep = "migrate_apply" | "revert_apply" | "copy_back_apply";

const describe = (w: ZohoCutoverWorkerModes) =>
  `${w.instanceId} (group mirror ${w.groupMode}, fulfilment ${w.fulfilmentMode}, catalogue ${w.catalogueMode})`;

/**
 * Why the running system does not allow this cut-over write now, or null when it does. Reads only
 * what the running workers reported (design 4.3): never the environment of the shell the script
 * runs in, so a missing or different variable there cannot read as "safe".
 *
 * - The apply needs every running worker's print group mirror in the shadow (`shadow`: the
 *   fulfilment mirror live, `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run`), or the mirror would write the
 *   numbered plan back over the open conversion at the next sale.
 * - The revert needs every running worker's print group mirror live again (the shadow lifted) and
 *   the inbound print sync not live, so nothing undoes the revert behind it.
 *
 * At least one worker must have reported within the window: with none, nothing proves what the
 * running system does, so the write is refused.
 */
export function cutoverGuardRefusal(
  step: CutoverGuardStep,
  workers: readonly ZohoCutoverWorkerModes[],
  now: Date,
): string | null {
  const since = now.getTime() - CUTOVER_WORKER_FRESH_MS;
  const running = workers.filter((w) => w.seenAt.getTime() >= since);
  if (running.length === 0) {
    return `No running worker has reported its Zoho print modes in the last ${CUTOVER_WORKER_FRESH_MS / 60_000} minutes: start (or restart) the worker with the cut-over's settings, wait for it to report, and run this again`;
  }
  if (step === "migrate_apply") {
    const writing = running.filter((w) => w.groupMode !== "shadow");
    if (writing.length > 0) {
      return `The running print group mirror is not in the cut-over's shadow on ${writing.map(describe).join("; ")}: set ZOHO_FULFILMENT_MIRROR_MODE=live and ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run on the worker and restart it (an old instance drops out ${CUTOVER_WORKER_FRESH_MS / 60_000} minutes after it stops)`;
    }
    return null;
  }
  if (step === "copy_back_apply") {
    // The revert after the flip copies Zoho's edits into LAX first: the inbound sync must not be
    // applying behind it, and the group mirror must still be shadowed, or the next sale would
    // write LAX's older values over the Zoho edits before they are copied.
    const live = running.filter((w) => w.catalogueMode === "live");
    if (live.length > 0) {
      return `The inbound print sync is live on ${live.map(describe).join("; ")}: set ZOHO_PRINT_CATALOGUE_MODE=off on the worker and restart it first`;
    }
    const writing = running.filter((w) => w.groupMode === "live");
    if (writing.length > 0) {
      return `The print group mirror is live on ${writing.map(describe).join("; ")}: keep ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run until the copy-back has run, then lift it and run the revert`;
    }
    return null;
  }
  const catalogueLive = running.filter((w) => w.catalogueMode === "live");
  if (catalogueLive.length > 0) {
    return `The inbound print sync is live on ${catalogueLive.map(describe).join("; ")}: set ZOHO_PRINT_CATALOGUE_MODE=off on the worker and restart it first`;
  }
  const notLive = running.filter((w) => w.groupMode !== "live");
  if (notLive.length > 0) {
    return `The running print group mirror is not live on ${notLive.map(describe).join("; ")}: set ZOHO_PRINT_GROUP_MIRROR_MODE=follow with ZOHO_FULFILMENT_MIRROR_MODE=live on the worker and restart it first`;
  }
  return null;
}

/** The guard over the store the running workers report to. */
export function cutoverGuard(
  workers: Pick<IZohoCutoverWorkerModes, "seenSince">,
  now: () => Date,
): (step: CutoverGuardStep) => Promise<string | null> {
  return async (step) => {
    const at = now();
    const seen = await workers.seenSince(new Date(at.getTime() - CUTOVER_WORKER_FRESH_MS));
    return cutoverGuardRefusal(step, seen, at);
  };
}
