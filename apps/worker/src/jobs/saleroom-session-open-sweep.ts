import {
  SALEROOM_SESSION_IDLE_MS,
  saleroomSessionAlertDay,
  saleroomSessionLeftOpen,
} from "@auction/domain";
import { Sentry } from "@auction/observability";
import type { ISaleroomSessionOpenSweepReader } from "@auction/persistence/interfaces";
import type pino from "pino";
import type { ISaleroomSessionOpenAlerts } from "../saleroom/saleroom-session-open-alerts.js";

/** More sessions left open at once would be unusual; the longest-quiet are alerted first. */
const SWEEP_BATCH = 100;

export type SaleroomSessionOpenSweepResult = {
  /** Sessions the rule found left open. */
  leftOpen: number;
  /** Alerts raised this run: the rest had already been raised today. */
  alerted: number;
  failed: number;
};

/**
 * Looks for saleroom sessions left open by mistake and alerts staff. It never closes a session:
 * a person does, from the banner or the clerk console. A session that stays open is alerted
 * once a day (the day is UTC). One session that cannot be alerted is reported and does not stop
 * the rest; the job then fails so the sweep shows in Failed jobs and is tried again.
 */
export async function runSaleroomSessionOpenSweepJob(options: {
  reader: ISaleroomSessionOpenSweepReader;
  alerts: ISaleroomSessionOpenAlerts;
  log: pino.Logger;
  now?: () => Date;
}): Promise<SaleroomSessionOpenSweepResult> {
  const { reader, alerts, log, now = () => new Date() } = options;
  const at = now();
  const result: SaleroomSessionOpenSweepResult = { leftOpen: 0, alerted: 0, failed: 0 };
  const candidates = await reader.listCandidates({
    endedBefore: at,
    idleBefore: new Date(at.getTime() - SALEROOM_SESSION_IDLE_MS),
    limit: SWEEP_BATCH,
  });
  const today = new Date(`${saleroomSessionAlertDay(at)}T00:00:00.000Z`);
  for (const candidate of candidates) {
    // The query only narrows the list: the domain rule is what decides.
    const leftOpen = saleroomSessionLeftOpen({
      status: candidate.status,
      lastActivityAt: candidate.lastActivityAt,
      saleEndTime: candidate.saleEndTime,
      now: at,
    });
    if (!leftOpen) continue;
    result.leftOpen += 1;
    try {
      if (await alerts.raise(candidate, leftOpen, today)) {
        result.alerted += 1;
        log.warn(
          {
            sessionId: candidate.sessionId,
            saleId: candidate.saleId,
            idleHours: leftOpen.idleHours,
          },
          "saleroom_session_left_open",
        );
      }
    } catch (err) {
      result.failed += 1;
      log.error({ err, sessionId: candidate.sessionId }, "saleroom_session_left_open_alert_failed");
      Sentry.captureException(err, {
        tags: { job: "saleroom_session_open_sweep" },
        extra: { sessionId: candidate.sessionId, saleId: candidate.saleId },
      });
    }
  }
  log.info(result, "saleroom session open sweep done");
  return result;
}
