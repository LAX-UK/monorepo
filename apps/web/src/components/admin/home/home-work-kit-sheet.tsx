import {
  type HomeAssignedBlock,
  type HomeBlock,
  type HomeChartsBlock,
  type HomeKpiBandBlock,
  type HomeModel,
  buildHomeModel,
} from "@/lib/admin/home/home-model";
import {
  DEFAULT_HOME_URL_STATE,
  type HomeUrlState,
  buildHomeHref,
} from "@/lib/admin/home/home-url-state";
import type { LinkComponent } from "@auction/ui/lax/link";
import { PlainLink } from "@auction/ui/lax/link";
import type * as React from "react";
import { Assigned, hasAssigned } from "./assigned";
import { HOME_KIT_ROLES, type HomeKitRole } from "./home-kit-roles";
import { HOME_FIXTURE_NOW, HOME_FIXTURE_TONIGHT } from "./home-metrics-fixtures";
import { HomeRetry } from "./home-retry";
import { type HomeWorkMode, type HomeWorkScenario, homeWorkLoaders } from "./home-summary-fixtures";
import { LiveStrip, LiveStripSkeleton } from "./live-strip";
import { NeedsYou } from "./needs-you";
import { NeedsYouRowLayout } from "./needs-you-row";
import { SalesBlock } from "./sales-block";
import { Today } from "./today";

/**
 * The work sections of the Bid admin home on the kit sheet: each role's live strip, Needs you,
 * Assigned to you, Today and Sales in every state, drawn from fixtures through the same model and
 * views the page uses, with no route and no network. Reached with the charts at `/admin/kit/home`
 * in dev and test builds only (the file is `page.kit.tsx`); nothing here is a route in a deploy
 * build. Which sections a person gets, in what order and in which variant is the model's decision.
 */

/** The work blocks: every block but the KPI band and charts, which are the other sheet's. */
type WorkBlock = Exclude<HomeBlock, HomeKpiBandBlock | HomeChartsBlock>;

/** A block with what its own read answered (or "loading"), typed to that block's data. */
type BlockEntry<B extends WorkBlock> = B extends WorkBlock
  ? { id: B["id"]; block: B; load: Awaited<ReturnType<B["load"]>> | "loading" }
  : never;
type WorkEntry = BlockEntry<WorkBlock>;

type Shown = "liveStrip" | "needsYou" | "today" | "sales";

export type ResolvedHomeWork = {
  role: HomeKitRole;
  model: HomeModel;
  now: Date;
  /** What each work block's own read answered, or "loading". */
  loads: readonly WorkEntry[];
  /** Draw only these blocks (a scenario shows one piece of the page). */
  only?: readonly Shown[];
  /** A note under the state's label, for a state that draws nothing. */
  note?: string;
};

type ResolveOptions = {
  mode: HomeWorkMode | "loading";
  scenario?: HomeWorkScenario;
  state?: HomeUrlState;
  only?: readonly Shown[];
  note?: string;
};

/** Runs the real model for a role and reads each work block the way the page would. */
export async function resolveHomeWork(
  role: HomeKitRole,
  { mode, scenario, state = DEFAULT_HOME_URL_STATE, only, note }: ResolveOptions,
): Promise<ResolvedHomeWork> {
  const now = role.tonight ? HOME_FIXTURE_TONIGHT : HOME_FIXTURE_NOW;
  const model = buildHomeModel(
    { staffRoles: [...role.roles] },
    state,
    homeWorkLoaders(role, mode === "loading" ? "ready" : mode, scenario, now),
  );
  const loading = mode === "loading";
  const read = async (block: HomeBlock): Promise<WorkEntry | null> => {
    switch (block.id) {
      case "liveStrip":
        return { id: block.id, block, load: loading ? "loading" : await block.load() };
      case "needsYou":
        return { id: block.id, block, load: loading ? "loading" : await block.load() };
      case "assigned":
        return { id: block.id, block, load: loading ? "loading" : await block.load() };
      case "today":
        return { id: block.id, block, load: loading ? "loading" : await block.load() };
      case "sales":
        return { id: block.id, block, load: loading ? "loading" : await block.load() };
      default:
        return null;
    }
  };
  const loads = (await Promise.all(model.blocks.map(read))).filter(
    (entry): entry is WorkEntry => entry !== null,
  );
  return { role, model, now, loads, ...(only ? { only } : {}), ...(note ? { note } : {}) };
}

type Links = { Link: LinkComponent; StateLink: LinkComponent };

function retryFor(block: WorkBlock, StateLink: LinkComponent) {
  return <HomeRetry href={buildHomeHref(block.state)} StateLink={StateLink} />;
}

/** The work sections in the order the model gives them, 24px apart (H6). */
export function HomeWorkBlocks({
  resolved,
  Link,
  StateLink,
}: { resolved: ResolvedHomeWork } & Links) {
  const { loads, now, only } = resolved;
  const wanted = (id: Shown) => only === undefined || only.includes(id);
  const assigned = loads.find(
    (entry): entry is BlockEntry<HomeAssignedBlock> => entry.id === "assigned",
  );
  const rendered: Array<{ id: string; node: React.ReactNode }> = [];
  for (const entry of loads) {
    switch (entry.id) {
      case "liveStrip": {
        if (!wanted("liveStrip")) break;
        const { block, load } = entry;
        rendered.push({
          id: entry.id,
          node:
            load === "loading" ? (
              // While the strip loads it is drawn only when the sales read counts a live sale.
              <LiveStripSkeleton variant={block.variant} liveSales={2} />
            ) : (
              <LiveStrip
                load={load}
                variant={block.variant}
                showHammer={block.showHammer}
                now={now}
                Link={Link}
                retry={retryFor(block, StateLink)}
              />
            ),
        });
        break;
      }
      case "needsYou": {
        if (!wanted("needsYou")) break;
        const { block, load } = entry;
        rendered.push({
          id: "needsYouRow",
          node: (
            <NeedsYouRowLayout>
              <NeedsYou
                load={load}
                scope={block.scope}
                Link={Link}
                retry={retryFor(block, StateLink)}
              />
              {assigned && drawsAssigned(assigned.load) ? (
                <Assigned
                  load={assigned.load}
                  now={now}
                  Link={Link}
                  retry={retryFor(assigned.block, StateLink)}
                />
              ) : null}
            </NeedsYouRowLayout>
          ),
        });
        break;
      }
      case "today": {
        if (!wanted("today")) break;
        const { block, load } = entry;
        rendered.push({
          id: entry.id,
          node: <Today load={load} now={now} Link={Link} retry={retryFor(block, StateLink)} />,
        });
        break;
      }
      case "sales": {
        if (!wanted("sales")) break;
        const { block, load } = entry;
        rendered.push({
          id: entry.id,
          node: (
            <SalesBlock
              load={load}
              state={block.state}
              now={now}
              rows={block.rows}
              canCreate={block.canCreate}
              Link={Link}
              StateLink={StateLink}
              retry={retryFor(block, StateLink)}
            />
          ),
        });
        break;
      }
      default:
        break;
    }
  }
  return (
    <div className="flex flex-col gap-6">
      {rendered.map(({ id, node }) => (
        <div key={id} data-work-section={id}>
          {node}
        </div>
      ))}
      {resolved.note ? <p className="m-0 text-staff-sm text-staff-muted">{resolved.note}</p> : null}
    </div>
  );
}

/** While loading the column is kept (Assigned has a skeleton); once read, `hasAssigned` decides. */
function drawsAssigned(load: BlockEntry<HomeAssignedBlock>["load"]): boolean {
  return load === "loading" ? true : hasAssigned(load);
}

// ---------------------------------------------------------------------------------------------
// The sheet
// ---------------------------------------------------------------------------------------------

type SheetState = { id: string; label: string; resolved: ResolvedHomeWork };

export type ResolvedHomeWorkSheet = {
  roles: ReadonlyArray<{ role: HomeKitRole; states: readonly SheetState[] }>;
  /** Single pieces of the page in the situations the roles' own states do not cover. */
  scenarios: readonly SheetState[];
};

const byId = (id: string) => {
  const role = HOME_KIT_ROLES.find((entry) => entry.id === id);
  if (!role) throw new Error(`No kit role ${id}`);
  return role;
};

/** Resolves every role's states and the scenarios, once, for the sheet to draw synchronously. */
export async function resolveHomeWorkSheet(
  roles: readonly HomeKitRole[] = HOME_KIT_ROLES,
): Promise<ResolvedHomeWorkSheet> {
  const roleStates = await Promise.all(
    roles.map(async (role) => ({
      role,
      states: await Promise.all(
        (
          [
            ["ready", "Ready", "ready"],
            ["empty", "Empty: nothing waits, nothing is live", "empty"],
            ["loading", "Loading: skeletons at the final sizes", "loading"],
            ["failed", "First load failed: each block says so and offers Try again", "failed"],
          ] as const
        ).map(async ([id, label, mode]) => ({
          id: `${role.id}/${id}`,
          label,
          resolved: await resolveHomeWork(role, { mode }),
        })),
      ),
    })),
  );
  const admin = byId("administrator");
  const sheet = async (id: string, label: string, role: HomeKitRole, options: ResolveOptions) => ({
    id,
    label,
    resolved: await resolveHomeWork(role, options),
  });
  const scenarios = await Promise.all([
    sheet("live/full", "Live strip, full: Open console and View sale on each row", admin, {
      mode: "ready",
      scenario: { live: "both" },
      only: ["liveStrip"],
    }),
    sheet(
      "live/quiet",
      "Live strip, quiet: one line for people without saleroom access",
      byId("specialist"),
      {
        mode: "ready",
        scenario: { live: "closing" },
        only: ["liveStrip"],
      },
    ),
    sheet(
      "live/closing-hammer",
      "Live strip, closing, with the hammer so far (finance access)",
      byId("sales-manager-finance"),
      {
        mode: "ready",
        scenario: { live: "closing" },
        only: ["liveStrip"],
      },
    ),
    sheet(
      "live/more",
      "Seven live sales: the busiest three, then “4 more” from the sales count",
      admin,
      {
        mode: "ready",
        scenario: { live: "many", liveCount: 7 },
        only: ["liveStrip"],
      },
    ),
    sheet("live/without", "No live sale: the strip, and its skeleton, are absent", admin, {
      mode: "ready",
      scenario: { live: "none" },
      only: ["liveStrip"],
      note: "Nothing is drawn here.",
    }),
    sheet(
      "live/failed-quiet",
      "Quiet strip failed: Try again and the sales list, never the saleroom",
      byId("specialist"),
      {
        mode: "failed",
        only: ["liveStrip"],
      },
    ),
    sheet(
      "needs-you/dash-and-legal",
      "Needs you: a legal row and a dash row sit above the calm queues",
      admin,
      {
        mode: "ready",
        scenario: { summary: { unavailableQueues: ["purchase_problems"] } },
        only: ["needsYou"],
      },
    ),
    sheet(
      "needs-you/assigned-absent",
      "Assigned to you absent: Needs you takes the full width",
      admin,
      {
        mode: "ready",
        scenario: { summary: { noAssigned: true } },
        only: ["needsYou"],
      },
    ),
    sheet("today/more-than-five", "Today with more than five events", admin, {
      mode: "ready",
      scenario: { today: { many: true } },
      only: ["today"],
    }),
    sheet("today/partial-failure", "Today when some events could not load", admin, {
      mode: "ready",
      scenario: { today: { partial: true } },
      only: ["today"],
    }),
    sheet(
      "sales/department-filter",
      "Sales with the department filter, counts over every sale, and more than five sales",
      admin,
      {
        mode: "ready",
        state: { ...DEFAULT_HOME_URL_STATE, salesDept: "watches-clocks" },
        only: ["sales"],
      },
    ),
    sheet("sales/all-departments", "Sales, all departments: five of nine", admin, {
      mode: "ready",
      only: ["sales"],
    }),
    sheet(
      "sales/failed-can-create",
      "Sales failed for someone who can create sales: New sale stays, no skeleton",
      admin,
      {
        mode: "failed",
        only: ["sales"],
      },
    ),
    sheet(
      "sales/failed-read-only",
      "Sales failed for someone who cannot: no toolbar at all",
      byId("read-only"),
      {
        mode: "failed",
        only: ["sales"],
      },
    ),
  ]);
  return { roles: roleStates, scenarios };
}

function State({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div
      data-kit-state={id}
      className="flex min-w-0 flex-col gap-3 border-b border-staff-line-subtle py-6 last:border-b-0"
    >
      <p className="m-0 text-staff-xs font-medium text-staff-muted">{label}</p>
      {children}
    </div>
  );
}

/** Every role's work sections in every state, then the single-piece scenarios. */
export function HomeWorkKitSheet({
  sheet,
  Link = PlainLink,
  StateLink = PlainLink,
}: {
  sheet: ResolvedHomeWorkSheet;
  /** For rows that open another page. */
  Link?: LinkComponent;
  /** For a change that stays on Home: a department and Try again. */
  StateLink?: LinkComponent;
}) {
  const links = { Link, StateLink };
  return (
    <div data-kit-sheet="work" className="flex flex-col gap-6">
      {sheet.roles.map(({ role, states }) => (
        <section
          key={role.id}
          aria-labelledby={`home-work-kit-${role.id}`}
          data-kit-role={role.id}
          className="flex flex-col"
        >
          <header className="flex flex-col gap-1 pb-2">
            <h2
              id={`home-work-kit-${role.id}`}
              className="m-0 font-staff-display text-staff-lg font-semibold"
            >
              {role.title}
            </h2>
            <p className="m-0 max-w-[72ch] text-staff-sm text-staff-muted">{role.description}</p>
          </header>
          {states.map((state) => (
            <State key={state.id} id={state.id} label={state.label}>
              <HomeWorkBlocks resolved={state.resolved} {...links} />
            </State>
          ))}
        </section>
      ))}
      <section
        aria-labelledby="home-work-kit-scenarios"
        data-kit-role="scenarios"
        className="flex flex-col"
      >
        <header className="flex flex-col gap-1 pb-2">
          <h2
            id="home-work-kit-scenarios"
            className="m-0 font-staff-display text-staff-lg font-semibold"
          >
            Single pieces
          </h2>
          <p className="m-0 max-w-[72ch] text-staff-sm text-staff-muted">
            The live strip, Needs you, Today and Sales in the situations the roles above do not show
            side by side.
          </p>
        </header>
        {sheet.scenarios.map((state) => (
          <State key={state.id} id={state.id} label={state.label}>
            <HomeWorkBlocks resolved={state.resolved} {...links} />
          </State>
        ))}
      </section>
    </div>
  );
}
