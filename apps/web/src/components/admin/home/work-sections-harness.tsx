import type { HomeLoad } from "@/lib/admin/home/home-load";
import { type HomeBlock, type HomeModel, buildHomeModel } from "@/lib/admin/home/home-model";
import { DEFAULT_HOME_URL_STATE } from "@/lib/admin/home/home-url-state";
import { PlainLink, StaffButton, StaffTooltipProvider, cn } from "@auction/staff-ui";
import type { UserStaffRole } from "@auction/types";
import type { HomeSummaryDto } from "@auction/validators";
import { Assigned } from "./assigned";
import { LiveStrip } from "./live-strip";
import { NeedsYou } from "./needs-you";
import { NeedsYouRowLayout } from "./needs-you-row";
import { SalesBlock } from "./sales-block";
import { canCreateSales } from "./sales-block-model";
import { Today } from "./today";
import {
  WORK_SECTIONS_NOW,
  WORK_SECTION_VIEWERS,
  type WorkSectionState,
  type WorkSectionViewerId,
  workSectionLoaders,
} from "./work-sections-fixtures";

/**
 * The work sections of the new Bid admin home, drawn from realistic fixtures for the people the
 * design names, with no route and no network. It is what the tests and the screenshots render; no
 * page imports it. It runs the real Home model (`buildHomeModel`) with fixture loaders, so which
 * sections a person gets, in what order and in which variant is the product's own decision, not
 * the harness's. The KPI band and charts belong to another change and are left out.
 */

// ---------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------

export type ResolvedWorkSections = {
  viewer: WorkSectionViewerId;
  state: WorkSectionState;
  model: HomeModel;
  /** The work blocks in page order, each with what its own read answered (or "loading"). */
  loads: ReadonlyArray<{ block: HomeBlock; load: HomeLoad<unknown> | "loading" }>;
};

const WORK_BLOCK_IDS = new Set(["liveStrip", "needsYou", "assigned", "today", "sales"]);

/** Runs the real model for the viewer and reads each work block the way the page would. */
export async function resolveWorkSections(
  viewer: WorkSectionViewerId,
  state: WorkSectionState,
): Promise<ResolvedWorkSections> {
  const model = buildHomeModel(
    { staffRoles: WORK_SECTION_VIEWERS[viewer].roles as UserStaffRole[] },
    DEFAULT_HOME_URL_STATE,
    workSectionLoaders(viewer, state),
  );
  const blocks = model.blocks.filter((block) => WORK_BLOCK_IDS.has(block.id));
  const loads = await Promise.all(
    blocks.map(async (block) => ({
      block,
      load: state === "loading" ? ("loading" as const) : await block.load(),
    })),
  );
  return { viewer, state, model, loads };
}

/** The page's link component takes `scroll`; a plain anchor does not, so the harness drops it. */
export function HarnessLink({
  scroll: _scroll,
  prefetch: _prefetch,
  ...props
}: React.ComponentProps<typeof PlainLink> & { scroll?: boolean; prefetch?: boolean }) {
  return <PlainLink {...props} />;
}

const retry = (
  <StaffButton type="button" variant="secondary" size="sm">
    Try again
  </StaffButton>
);

/** The work sections in the order the model gives them, 24px apart (H6). */
export function WorkSectionsHarness({
  resolved,
  now = WORK_SECTIONS_NOW,
  className,
}: {
  resolved: ResolvedWorkSections;
  now?: Date;
  className?: string;
}) {
  const { model, loads } = resolved;
  const canCreateSale = canCreateSales(model.roles as never);
  const find = <T,>(id: HomeBlock["id"]) =>
    loads.find((entry) => entry.block.id === id)?.load as HomeLoad<T> | "loading" | undefined;
  const summary = find<HomeSummaryDto>("needsYou") ?? find<HomeSummaryDto>("assigned");
  const rendered: Array<{ id: string; node: React.ReactNode }> = [];
  for (const { block, load } of loads) {
    switch (block.id) {
      case "liveStrip":
        rendered.push({
          id: block.id,
          node: (
            <LiveStrip
              load={load as never}
              variant={block.variant}
              showHammer={block.showHammer}
              now={now}
              Link={HarnessLink as never}
              retry={retry}
            />
          ),
        });
        break;
      case "needsYou": {
        const assignedBlock = loads.find((entry) => entry.block.id === "assigned");
        rendered.push({
          id: "needsYouRow",
          node: (
            <NeedsYouRowLayout
              needsYou={
                <NeedsYou
                  load={load as never}
                  scope={block.scope}
                  Link={HarnessLink as never}
                  retry={retry}
                />
              }
              assigned={
                assignedBlock && hasAssignedBlock(summary) ? (
                  <Assigned
                    load={assignedBlock.load as never}
                    now={now}
                    Link={HarnessLink as never}
                    retry={retry}
                  />
                ) : null
              }
            />
          ),
        });
        break;
      }
      case "assigned":
        break;
      case "today":
        rendered.push({
          id: block.id,
          node: <Today load={load as never} now={now} Link={HarnessLink as never} retry={retry} />,
        });
        break;
      case "sales":
        rendered.push({
          id: block.id,
          node: (
            <SalesBlock
              load={load as never}
              now={now}
              canCreateSale={canCreateSale}
              Link={HarnessLink as never}
              retry={retry}
            />
          ),
        });
        break;
      default:
        break;
    }
  }
  return (
    <div
      data-staff-ui=""
      data-staff-product="bid"
      data-viewer={resolved.viewer}
      data-state={resolved.state}
      className={cn("bg-staff-canvas p-4 font-staff text-staff-fg md:p-6", className)}
    >
      <h1 className="sr-only">Home</h1>
      <StaffTooltipProvider>
        <div className="flex flex-col gap-6">
          {rendered.map(({ id, node }) => (
            <div key={id} data-work-section={id}>
              {node}
            </div>
          ))}
        </div>
      </StaffTooltipProvider>
    </div>
  );
}

function hasAssignedBlock(load: HomeLoad<HomeSummaryDto> | "loading" | undefined): boolean {
  if (load === undefined) return false;
  // While loading the column is kept (Assigned has a skeleton); once read, `hasAssigned` decides.
  if (load === "loading") return true;
  if (load.status === "forbidden") return false;
  if (load.status === "unavailable") return true;
  return load.data.assigned !== null || load.data.unavailable.includes("assigned");
}
