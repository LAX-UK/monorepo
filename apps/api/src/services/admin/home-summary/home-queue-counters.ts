import type { StaffRoles, UserRole } from "@auction/types";
import type { HomeQueueId, HomeQueueTone } from "@auction/validators";
import type { AdminNavCounts } from "../admin-nav-counts.service.js";
import type { CountedQueue } from "./home-queue-tone.js";
import type { HomeQueueSource } from "./home-queues.js";

/** The person the per-person counters are read for. */
export type HomeCounterViewer = { userId: string; role: UserRole; staffRoles: StaffRoles };

/**
 * The counters behind the menu badges, as the home reads them. The shared ones come from the very
 * service the sidebar's `/admin/nav-counts` serves (one cached read, 30 seconds); the others are
 * read from the same services the endpoints behind the sidebar's per-person badges call. Each one
 * fails on its own: a counter that cannot be read is absent, never 0.
 */
export interface IHomeQueueCounters {
  navCounts(): Promise<AdminNavCounts>;
  dataRequests(): Promise<{ dueSoon: number; overdue: number }>;
  deliveriesWaiting(): Promise<number>;
  purchaseProblemsOpen(): Promise<number>;
  /** Unanswered client messages this person has, and how many are past their reply time. */
  inbox(viewer: HomeCounterViewer): Promise<{ waiting: number; overdue: number }>;
  /** New enquiries on this person's queue, and how many are past their reply time. */
  enquiries(viewer: HomeCounterViewer): Promise<{ waiting: number; late: number }>;
  /** Settled private sales awaiting the register, cut to this person, and the urgent ones. */
  privateSales(viewer: HomeCounterViewer): Promise<{ total: number; urgent: number }>;
}

export type HomeQueueCountReader = {
  /** The count for one source, or null when it could not be read. */
  read(source: HomeQueueSource): CountedQueue | null;
  /** The tone the menu was told for a nav-counted queue, so the row can match it. */
  navTone(id: HomeQueueId): HomeQueueTone | undefined;
  /** Sales running now, from the same nav counts. */
  liveSales: number | null;
  /** Did the shared nav counts fail to load at all? */
  navFailed: boolean;
};

async function settle<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

/** Reads every counter once, in parallel; the caller picks what the person may see. */
export async function loadHomeQueueCounts(
  counters: IHomeQueueCounters,
  wanted: ReadonlySet<HomeQueueSource["from"]>,
  viewer: HomeCounterViewer,
): Promise<HomeQueueCountReader> {
  const none = Promise.resolve(null);
  const [nav, requests, deliveries, problems, inbox, enquiries, privateSales] = await Promise.all([
    wanted.has("nav") ? settle(() => counters.navCounts()) : none,
    wanted.has("dataRequests") ? settle(() => counters.dataRequests()) : none,
    wanted.has("deliveries") ? settle(() => counters.deliveriesWaiting()) : none,
    wanted.has("purchaseProblems") ? settle(() => counters.purchaseProblemsOpen()) : none,
    wanted.has("inbox") ? settle(() => counters.inbox(viewer)) : none,
    wanted.has("enquiries") ? settle(() => counters.enquiries(viewer)) : none,
    wanted.has("privateSales") ? settle(() => counters.privateSales(viewer)) : none,
  ]);
  return {
    navFailed: wanted.has("nav") && nav === null,
    liveSales: typeof nav?.saleroomLiveCount === "number" ? nav.saleroomLiveCount : null,
    navTone: (id) => nav?.tones?.[id],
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
          return typeof deliveries === "number" ? { count: deliveries, overdue: 0 } : null;
        case "purchaseProblems":
          return typeof problems === "number" ? { count: problems, overdue: 0 } : null;
        case "inbox":
          return inbox ? { count: inbox.waiting, overdue: 0, pastTarget: inbox.overdue } : null;
        case "enquiries":
          return enquiries
            ? { count: enquiries.waiting, overdue: 0, pastTarget: enquiries.late }
            : null;
        case "privateSales":
          return privateSales ? { count: privateSales.total, overdue: privateSales.urgent } : null;
      }
    },
  };
}
