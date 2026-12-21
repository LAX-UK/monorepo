import type { AdminNavCounts } from "../admin-nav-counts.service.js";
import type { HomeQueueSource } from "./home-queues.js";

/**
 * The counters behind the menu badges, as the home reads them. The shared ones come from the very
 * service the sidebar's `/admin/nav-counts` serves (one cached read, 30 seconds); the three the
 * sidebar reads from their own endpoints are read from the same services those endpoints call.
 * Each one fails on its own: a counter that cannot be read is absent, never 0.
 */
export interface IHomeQueueCounters {
  navCounts(): Promise<AdminNavCounts>;
  dataRequests(): Promise<{ dueSoon: number; overdue: number }>;
  deliveriesWaiting(): Promise<number>;
  purchaseProblemsOpen(): Promise<number>;
}

export type HomeQueueCount = {
  /** Everything the queue counts, as its menu badge does. */
  count: number;
  /** Items past a legal or agreed date that the counter itself knows of (data requests). */
  overdue: number;
};

export type HomeQueueCountReader = {
  /** The count for one source, or null when it could not be read. */
  read(source: HomeQueueSource): HomeQueueCount | null;
  /** Sales running now, from the same nav counts. */
  liveSales: number | null;
  /** Did the shared nav counts fail to load? */
  navFailed: boolean;
};

async function settle<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

/** Reads every counter once, in parallel, whatever the viewer: the caller picks what they may see. */
export async function loadHomeQueueCounts(
  counters: IHomeQueueCounters,
  wanted: ReadonlySet<HomeQueueSource["from"]>,
): Promise<HomeQueueCountReader> {
  const [nav, requests, deliveries, problems] = await Promise.all([
    wanted.has("nav") ? settle(() => counters.navCounts()) : Promise.resolve(null),
    wanted.has("dataRequests") ? settle(() => counters.dataRequests()) : Promise.resolve(null),
    wanted.has("deliveries") ? settle(() => counters.deliveriesWaiting()) : Promise.resolve(null),
    wanted.has("purchaseProblems")
      ? settle(() => counters.purchaseProblemsOpen())
      : Promise.resolve(null),
  ]);
  return {
    navFailed: wanted.has("nav") && nav === null,
    liveSales: nav?.saleroomLiveCount ?? null,
    read(source) {
      switch (source.from) {
        case "nav": {
          const n = nav?.[source.key];
          return typeof n === "number" ? { count: n, overdue: 0 } : null;
        }
        case "dataRequests":
          // The menu counts requests overdue or due within seven days; overdue ones are past their legal date.
          return requests
            ? { count: requests.dueSoon + requests.overdue, overdue: requests.overdue }
            : null;
        case "deliveries":
          return deliveries === null ? null : { count: deliveries, overdue: 0 };
        case "purchaseProblems":
          return problems === null ? null : { count: problems, overdue: 0 };
      }
    },
  };
}
