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
 * a source that cannot be read is named in `unavailable`, never shown as nothing scheduled.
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

    const events: HomeTodayEventDto[] = [
      ...saleEvents(read(sales, "sales"), range, this.deps.departmentName, now),
      ...collectionEvents(read(collections, "collections"), now),
      ...disputeEvents(read(disputes, "disputes"), now),
      ...dataRequestEvents(read(requests, "data_requests"), range),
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
