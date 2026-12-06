import type pino from "pino";

/**
 * Runs `step` again a fixed time after the previous run finishes, never overlapping itself. A step
 * that throws is logged and the loop carries on. Each loop has its own timer, so a slow step in one
 * does not delay another.
 */
export function createIntervalLoop(options: {
  name: string;
  step: () => Promise<void>;
  intervalMs: number;
  log: pino.Logger;
}) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  async function loop(): Promise<void> {
    if (stopped) return;
    try {
      await options.step();
    } catch (err) {
      options.log.error({ err }, `${options.name} failed`);
    }
    if (!stopped) timer = setTimeout(loop, options.intervalMs);
  }

  return {
    start() {
      void loop();
    },
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
