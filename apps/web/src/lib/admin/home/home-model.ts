import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import {
  type CapabilityRequirement,
  type StaffRoles,
  type UserStaffRole,
  holdsOnlyStaffRole,
  normalizeStaffRoles,
  userHasAccessTo,
} from "@auction/types";
import {
  type HomeChartId,
  type HomeMetricsDto,
  type HomeSummaryDto,
  type HomeTodayDto,
  planHomeMetrics,
} from "@auction/validators";
import type { HomeLoad } from "./home-load";
import { onceHomeLoad } from "./home-load";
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
  sales: (limit: number) => Promise<HomeLoad<readonly AdminSaleReadinessRow[]>>;
};

type BlockBase<Id extends HomeBlockId, Data> = {
  id: Id;
  label: string;
  /** Read-only: marked View only and nothing to act on (H23). */
  viewOnly: boolean;
  load: () => Promise<HomeLoad<Data>>;
};

export type HomeLiveStripBlock = BlockBase<"liveStrip", readonly AdminSaleReadinessRow[]> & {
  /** The full strip with Open console, or one quiet line (H7). */
  variant: "full" | "quiet";
  /** Hammer so far, only with finance access (H10). */
  showHammer: boolean;
  rows: number;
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
export type HomeSalesBlock = BlockBase<"sales", readonly AdminSaleReadinessRow[]> & {
  rows: number;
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

  // One read per source, shared by the blocks that draw from it.
  const metrics = onceHomeLoad(() => loaders.metrics(state));
  const summary = onceHomeLoad(() => loaders.summary());
  const today = onceHomeLoad(() => loaders.today());
  const sales = onceHomeLoad(() => loaders.sales(SALES_ROWS));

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
      viewOnly,
      variant: can(HOME_LIVE_STRIP_FULL_ACCESS) ? "full" : "quiet",
      showHammer: money,
      rows: LIVE_STRIP_ROWS,
      load: sales,
    }),
    kpiBand: (): HomeKpiBandBlock => ({
      id: "kpiBand",
      label: HOME_BLOCK_DEFINITIONS.kpiBand.label,
      viewOnly,
      tiles,
      periodSwitch,
      load: metrics,
    }),
    chartsRow: (): HomeChartsBlock => ({
      id: "chartsRow",
      label: HOME_BLOCK_DEFINITIONS.chartsRow.label,
      viewOnly,
      charts,
      periodSwitch,
      load: metrics,
    }),
    needsYou: (): HomeNeedsYouBlock => ({
      id: "needsYou",
      label: HOME_BLOCK_DEFINITIONS.needsYou.label,
      viewOnly,
      scope: viewOnly ? "everyone" : "yours",
      load: summary,
    }),
    assigned: (): HomeAssignedBlock => ({
      id: "assigned",
      label: HOME_BLOCK_DEFINITIONS.assigned.label,
      viewOnly,
      load: summary,
    }),
    today: (): HomeTodayBlock => ({
      id: "today",
      label: HOME_BLOCK_DEFINITIONS.today.label,
      viewOnly,
      load: today,
    }),
    sales: (): HomeSalesBlock => ({
      id: "sales",
      label: HOME_BLOCK_DEFINITIONS.sales.label,
      viewOnly,
      rows: SALES_ROWS,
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
