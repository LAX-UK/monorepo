import type { IAdminHomeTodayReader } from "@auction/persistence/interfaces";
import {
  ADMIN_DASHBOARD_ACCESS,
  COLLECTIONS_READ_ACCESS,
  type CapabilityRequirement,
  DATA_REQUESTS_MANAGE_ACCESS,
  FINANCE_ACCESS,
  SALEROOM_ACCESS,
  type StaffRoles,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import {
  HOME_METRICS_TIME_ZONE,
  HOME_TODAY_MAX_EVENTS,
  type HomeTodayDto,
  type HomeTodayEventDto,
  type HomeTodayEventType,
} from "@auction/validators";
import type { AppLogger } from "../../../lib/logger.js";
import { londonDaySpan } from "../home-metrics/home-metrics-window.js";
import {
  collectionEvents,
  dataRequestEvents,
  disputeEvents,
  saleEvents,
  sortEvents,
} from "./home-today-events.js";

/** What a person needs to see each kind of event: the page that event lives on. */
export const HOME_TODAY_EVENT_ACCESS: Record<HomeTodayEventType, CapabilityRequirement> = {
  sale_opens: ADMIN_DASHBOARD_ACCESS,
  first_lot_closes: ADMIN_DASHBOARD_ACCESS,
  sale_closes: ADMIN_DASHBOARD_ACCESS,
  telephone_bidding: SALEROOM_ACCESS,
  collections: COLLECTIONS_READ_ACCESS,
  dispute_due: FINANCE_ACCESS,
  data_request_due: DATA_REQUESTS_MANAGE_ACCESS,
};

/**
 * Thrown when every source read for this viewer failed: nothing is known about today, so the read
 * as a whole is unavailable (the route answers 503) rather than an empty day with a note.
 */
export class HomeTodayUnavailableError extends Error {
  constructor(message = "Today's events are unavailable") {
    super(message);
    this.name = "HomeTodayUnavailableError";
  }
}

export type HomeTodayViewer = { role: UserRole; staffRoles: StaffRoles };

export type AdminHomeTodayDeps = {
  reader: IAdminHomeTodayReader;
  /** The department's name for a slug, or null; the one registry stays with the caller. */
  departmentName: (slug: string | null) => string | null;
  /** Open data requests whose legal due date is this London day ("YYYY-MM-DD"). */
  dataRequestsDue: (dateKey: string) => Promise<{ reference: string }[]>;
  now?: () => Date;
  log?: Pick<AppLogger, "warn">;
};

/**
 * `GET /admin/home/today`: what is scheduled for today in London, as the timeline's events.
 * Each kind of event is read only when the person may see it, and each read fails on its own:
 * a source that cannot be read is named in `unavailable`, never shown as nothing scheduled. When
 * every source read for the person fails, `HomeTodayUnavailableError` is thrown instead.
 */
export class AdminHomeTodayService {
  private readonly now: () => Date;

  constructor(private readonly deps: AdminHomeTodayDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async getToday(viewer: HomeTodayViewer): Promise<HomeTodayDto> {
    const now = this.now();
    const { key, range } = londonDaySpan(now);
    const may = (type: HomeTodayEventType) =>
      userHasAccessTo(viewer.role, viewer.staffRoles, HOME_TODAY_EVENT_ACCESS[type]);

    const wantsSales = may("sale_opens") || may("telephone_bidding");
    const none = Promise.resolve<never[]>([]);
    const requested = [
      wantsSales,
      may("collections"),
      may("dispute_due"),
      may("data_request_due"),
    ].filter(Boolean).length;
    const unavailable: HomeTodayDto["unavailable"] = [];
    // Each source is read on its own: one that fails is named, and the rest still draw.
    const [sales, collections, disputes, requests] = await Promise.allSettled([
      wantsSales ? this.deps.reader.sales(range, now) : none,
      may("collections") ? this.deps.reader.collections(range) : none,
      may("dispute_due") ? this.deps.reader.disputesDue(range) : none,
      may("data_request_due") ? this.deps.dataRequestsDue(key) : none,
    ]);
    const read = <T>(
      result: PromiseSettledResult<readonly T[]>,
      source: HomeTodayDto["unavailable"][number],
    ): readonly T[] => {
      if (result.status === "fulfilled") return result.value;
      this.deps.log?.warn(
        { source, error: result.reason instanceof Error ? result.reason.message : "unknown error" },
        "admin home today: source unavailable",
      );
      unavailable.push(source);
      return [];
    };

    const sourceEvents = {
      sales: read(sales, "sales"),
      collections: read(collections, "collections"),
      disputes: read(disputes, "disputes"),
      requests: read(requests, "data_requests"),
    };
    // Every source this viewer reads failed: nothing is known, which is not an empty day.
    if (requested > 0 && unavailable.length === requested) throw new HomeTodayUnavailableError();

    const events: HomeTodayEventDto[] = [
      ...saleEvents(sourceEvents.sales, range, this.deps.departmentName, now),
      ...collectionEvents(sourceEvents.collections, now),
      ...disputeEvents(sourceEvents.disputes, now),
      ...dataRequestEvents(sourceEvents.requests, range),
    ].filter((event) => may(event.type));

    const sorted = sortEvents(events);
    return {
      generatedAt: now.toISOString(),
      timeZone: HOME_METRICS_TIME_ZONE,
      date: key,
      events: sorted.slice(0, HOME_TODAY_MAX_EVENTS),
      total: sorted.length,
      unavailable,
    };
  }
}
