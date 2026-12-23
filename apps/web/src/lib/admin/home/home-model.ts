import {
  type CapabilityRequirement,
  SALES_ACCESS,
  type StaffRoles,
  type UserStaffRole,
  holdsOnlyStaffRole,
  normalizeStaffRoles,
  userHasAccessTo,
} from "@auction/types";
import {
  HOME_ALL_DEPARTMENTS,
  type HomeChartId,
  type HomeMetricsDto,
  type HomeSummaryDto,
  type HomeTodayDto,
  planHomeMetrics,
} from "@auction/validators";
import type { HomeLoad } from "./home-load";
import { homeReady, onceHomeLoad } from "./home-load";
import {
  HOME_BLOCK_DEFINITIONS,
  HOME_BLOCK_ORDER,
  HOME_CLERK_BLOCK_ORDER,
  HOME_HEADER_ACTIONS,
  HOME_LIVE_STRIP_FULL_ACCESS,
  HOME_MONEY_ACCESS,
  type HomeBlockId,
  type HomeChartEntry,
  type HomeHeaderActionDefinition,
  type HomeKpiEntry,
  homeChartEntry,
  homeKpiEntry,
} from "./home-registry";
import type { HomeLiveStripData, HomeSalesData } from "./home-sales-data";
import type { HomeUrlState } from "./home-url-state";

/**
 * The model of Home: given who is looking and what the URL says, which blocks are on the page, in
 * what order, with what to read and how to load it. No React and no fetching of its own: the
 * loaders are handed in, so the same model runs on the server and in tests.
 *
 * - Sections follow permissions, never role names; several roles give the union (H22).
 * - Blocks someone can never use are absent, not greyed.
 * - Each block loads, and fails, on its own (H24): a loader never throws and answers ready,
 *   unavailable or forbidden.
 */

/** What the model needs to know about the person. */
export type HomeSession = {
  staffRoles: StaffRoles;
};

/** The reads a Home can make. Each answers for its own block and never throws. */
export type HomeLoaders = {
  metrics: (state: HomeUrlState) => Promise<HomeLoad<HomeMetricsDto>>;
  summary: () => Promise<HomeLoad<HomeSummaryDto>>;
  today: () => Promise<HomeLoad<HomeTodayDto>>;
  /** The live and coming-up sales of a department ("all" for every one), with the counts of each. */
  sales: (limit: number, department: string) => Promise<HomeLoad<HomeSalesData>>;
  /**
   * How many listed sales are live: a count-only read, cheap enough to wait for before anything is
   * drawn. It gates the live strip's skeleton; the strip itself reads the sales.
   */
  liveCount: () => Promise<HomeLoad<number>>;
};

type BlockBase<Id extends HomeBlockId, Data> = {
  id: Id;
  label: string;
  /** The URL's state, so a block's own links (Try again, a department) keep the page as it is. */
  state: HomeUrlState;
  /** Read-only: marked View only and nothing to act on (H23). */
  viewOnly: boolean;
  load: () => Promise<HomeLoad<Data>>;
};

export type HomeLiveStripBlock = BlockBase<"liveStrip", HomeLiveStripData> & {
  /** The full strip with Open console, or one quiet line (H7). */
  variant: "full" | "quiet";
  /** Hammer so far, only with finance access (H10). */
  showHammer: boolean;
  rows: number;
  /** The count of live sales the skeleton waits for, so it never flashes for a house with none. */
  liveCount: () => Promise<HomeLoad<number>>;
};

export type HomeKpiBandBlock = BlockBase<"kpiBand", HomeMetricsDto> & {
  tiles: readonly HomeKpiEntry[];
  /** False for the clerk's tonight-only band (H9). */
  periodSwitch: boolean;
};

export type HomeChartsBlock = BlockBase<"chartsRow", HomeMetricsDto> & {
  charts: readonly HomeChartEntry[];
  periodSwitch: boolean;
};

export type HomeNeedsYouBlock = BlockBase<"needsYou", HomeSummaryDto> & {
  /** "Your areas", or "Everyone's queues" for Read-only. */
  scope: "yours" | "everyone";
};

export type HomeAssignedBlock = BlockBase<"assigned", HomeSummaryDto>;
export type HomeTodayBlock = BlockBase<"today", HomeTodayDto>;
export type HomeSalesBlock = BlockBase<"sales", HomeSalesData> & {
  rows: number;
  /** Whether the viewer may create sales: the empty copy and "New sale" follow it. */
  canCreate: boolean;
};

export type HomeBlock =
  | HomeLiveStripBlock
  | HomeKpiBandBlock
  | HomeChartsBlock
  | HomeNeedsYouBlock
  | HomeAssignedBlock
  | HomeTodayBlock
  | HomeSalesBlock;

export type HomeHeaderAction = Pick<HomeHeaderActionDefinition, "id" | "label" | "href">;

export type HomeModel = {
  roles: readonly UserStaffRole[];
  state: HomeUrlState;
  /** Read-only: the house at a glance, marked View only (H23). */
  viewOnly: boolean;
  /** Whether the person holds `finance.read`: money appears only then (H10). */
  money: boolean;
  /** The one header action, or null (H21). */
  headerAction: HomeHeaderAction | null;
  /** Whether the period switch is drawn: not for a band that is tonight only. */
  periodSwitch: boolean;
  /** Whether the department filter is drawn: only where a KPI follows it. */
  departmentFilter: boolean;
  blocks: readonly HomeBlock[];
};

const LIVE_STRIP_ROWS = 3;
const SALES_ROWS = 5;

/**
 * Which charts are drawn for a period. By sale swaps the hammer line for the columns of the last
 * eight closed sales (H11); every other period keeps the line.
 */
function chartsForPeriod(ids: readonly HomeChartId[], period: HomeUrlState["period"]) {
  return ids.filter((id) =>
    period === "sale" ? id !== "salesPerformance" : id !== "salesColumns",
  );
}

function pickHeaderAction(
  roles: readonly UserStaffRole[],
  can: (req: CapabilityRequirement) => boolean,
): HomeHeaderAction | null {
  // Roles come in the canonical order, so a person with two roles always gets the same action.
  for (const role of roles) {
    const action = HOME_HEADER_ACTIONS[role];
    if (action && can(action.requires)) {
      return { id: action.id, label: action.label, href: action.href };
    }
  }
  return null;
}

export function buildHomeModel(
  session: HomeSession,
  state: HomeUrlState,
  loaders: HomeLoaders,
): HomeModel {
  const roles = normalizeStaffRoles(session.staffRoles);
  const can = (req: CapabilityRequirement) => userHasAccessTo("staff", roles, req);
  const plan = planHomeMetrics(roles);
  const money = can(HOME_MONEY_ACCESS);
  const viewOnly = holdsOnlyStaffRole(roles, "read_only");
  const canCreate = can(SALES_ACCESS);

  // One read per source, shared by the blocks that draw from it.
  const metrics = onceHomeLoad(() => loaders.metrics(state));
  const summary = onceHomeLoad(() => loaders.summary());
  const today = onceHomeLoad(() => loaders.today());
  // The live strip is the house's, whatever department the Sales filter has chosen.
  const salesAll = onceHomeLoad(() => loaders.sales(SALES_ROWS, HOME_ALL_DEPARTMENTS));
  const sales =
    state.salesDept === HOME_ALL_DEPARTMENTS
      ? salesAll
      : onceHomeLoad(async () => {
          const chosen = await loaders.sales(SALES_ROWS, state.salesDept);
          // A department with no sale is not a choice the filter offers: show everything instead.
          return chosen.status === "ready" &&
            !chosen.data.departments.some((entry) => entry.slug === state.salesDept)
            ? salesAll()
            : chosen;
        });
  const liveCount = onceHomeLoad(() => loaders.liveCount());
  const liveStrip = onceHomeLoad(async (): Promise<HomeLoad<HomeLiveStripData>> => {
    const read = await salesAll();
    if (read.status !== "ready") return read;
    // Rows and count come from the one read, so "N more" counts the sales the rows are drawn from.
    return homeReady({
      rows: read.data.rows.filter((row) => row.live),
      liveSales: read.data.live,
    });
  });

  // The plan already swaps money for counts without finance.read; this is the second lock.
  const tiles = plan.kpiIds
    .map(homeKpiEntry)
    .filter((tile) => (!tile.money || money) && can(tile.definition.requires));
  const charts = chartsForPeriod(plan.chartIds, state.period)
    .map(homeChartEntry)
    .filter((chart) => (!chart.money || money) && can(chart.requires));

  const periodSwitch = tiles.some((tile) => tile.definition.window === "period");
  const departmentFilter = tiles.some((tile) => tile.definition.departmentScoped);

  const make = {
    liveStrip: (): HomeLiveStripBlock => ({
      id: "liveStrip",
      label: HOME_BLOCK_DEFINITIONS.liveStrip.label,
      state,
      viewOnly,
      variant: can(HOME_LIVE_STRIP_FULL_ACCESS) ? "full" : "quiet",
      showHammer: money,
      rows: LIVE_STRIP_ROWS,
      liveCount,
      load: liveStrip,
    }),
    kpiBand: (): HomeKpiBandBlock => ({
      id: "kpiBand",
      label: HOME_BLOCK_DEFINITIONS.kpiBand.label,
      state,
      viewOnly,
      tiles,
      periodSwitch,
      load: metrics,
    }),
    chartsRow: (): HomeChartsBlock => ({
      id: "chartsRow",
      label: HOME_BLOCK_DEFINITIONS.chartsRow.label,
      state,
      viewOnly,
      charts,
      periodSwitch,
      load: metrics,
    }),
    needsYou: (): HomeNeedsYouBlock => ({
      id: "needsYou",
      label: HOME_BLOCK_DEFINITIONS.needsYou.label,
      state,
      viewOnly,
      scope: viewOnly ? "everyone" : "yours",
      load: summary,
    }),
    assigned: (): HomeAssignedBlock => ({
      id: "assigned",
      label: HOME_BLOCK_DEFINITIONS.assigned.label,
      state,
      viewOnly,
      load: summary,
    }),
    today: (): HomeTodayBlock => ({
      id: "today",
      label: HOME_BLOCK_DEFINITIONS.today.label,
      state,
      viewOnly,
      load: today,
    }),
    sales: (): HomeSalesBlock => ({
      id: "sales",
      label: HOME_BLOCK_DEFINITIONS.sales.label,
      state,
      viewOnly,
      rows: SALES_ROWS,
      canCreate,
      load: sales,
    }),
  } satisfies Record<HomeBlockId, () => HomeBlock>;

  const present = (id: HomeBlockId): boolean => {
    if (!can(HOME_BLOCK_DEFINITIONS[id].requires)) return false;
    if (id === "kpiBand") return tiles.length > 0;
    if (id === "chartsRow") return charts.length > 0;
    // Read-only has nothing assigned to it (H23); the block is absent, not empty.
    if (id === "assigned") return !viewOnly;
    return true;
  };

  const order = holdsOnlyStaffRole(roles, "saleroom_clerk")
    ? HOME_CLERK_BLOCK_ORDER
    : HOME_BLOCK_ORDER;

  return {
    roles,
    state,
    viewOnly,
    money,
    headerAction: viewOnly ? null : pickHeaderAction(roles, can),
    periodSwitch,
    departmentFilter,
    blocks: order.filter(present).map((id) => make[id]()),
  };
}
