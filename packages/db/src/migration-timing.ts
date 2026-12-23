export interface MigrationTiming {
  tag: string;
  startedAt: string;
  durationMs: number;
}

const SLOWEST_COUNT = 10;

type Log = (line: string) => void;

/**
 * Records how long each migration takes and logs one line per migration plus a final summary,
 * so a production window can note its slowest migrations. Timing only: it never changes what runs.
 */
export function createMigrationTimer(log: Log = console.log, now: () => number = Date.now) {
  const timings: MigrationTiming[] = [];
  const runStart = now();

  return {
    async measure<T>(tag: string, run: () => Promise<T>): Promise<T> {
      const start = now();
      try {
        return await run();
      } finally {
        const timing = {
          tag,
          startedAt: new Date(start).toISOString(),
          durationMs: now() - start,
        };
        timings.push(timing);
        log(`Migration ${timing.tag} started=${timing.startedAt} duration_ms=${timing.durationMs}`);
      }
    },
    summarise(): void {
      if (timings.length === 0) return;
      const slowest = [...timings]
        .sort((a, b) => b.durationMs - a.durationMs)
        .slice(0, SLOWEST_COUNT)
        .map((t) => `${t.tag}=${t.durationMs}ms`)
        .join(", ");
      log(
        `Migration timing: count=${timings.length} total_ms=${now() - runStart} slowest=[${slowest}]`,
      );
    },
  };
}
