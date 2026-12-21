import { HOME_UNAVAILABLE } from "@/lib/admin/home/home-load";
import type {
  HomeAssignedBlock,
  HomeBlock,
  HomeLiveStripBlock,
  HomeModel,
} from "@/lib/admin/home/home-model";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import { redirectIfSessionExpired } from "@/lib/admin/redirect-if-session-expired.server";
import type * as React from "react";
import { Suspense } from "react";
import { Assigned, AssignedSection, AssignedSkeleton } from "./assigned";
import { HomeBlockBoundary } from "./home-block-boundary";
import { HomeChartsRow, HomeChartsRowSkeleton, HomeChartsRowView } from "./home-charts-row";
import { HomeKpiBand, HomeKpiBandSkeleton, HomeKpiBandView } from "./home-kpi-band";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRetry } from "./home-retry";
import { LiveStrip, LiveStripSection, LiveStripSkeleton } from "./live-strip";
import { NeedsYou, NeedsYouSection, NeedsYouSkeleton } from "./needs-you";
import { NeedsYouRowLayout } from "./needs-you-row";
import { SalesBlock, SalesBlockSection, SalesBlockSkeleton } from "./sales-block";
import { Today, TodaySection, TodaySkeleton } from "./today";

/**
 * The blocks of Home, composed from the model: each one in its own boundary and its own Suspense,
 * so it streams in with a skeleton the size of what it becomes and fails on its own, with its own
 * Try again, while the rest of the page carries on. The model decides which blocks a person gets
 * and in what order; nothing here names a role.
 */

/**
 * Runs a block's own read inside the block's boundary, so an ended session sends the person to
 * sign in instead of reaching the boundary as a failure. The read is the model's memoised one, so
 * the section below reuses the same settled promise.
 */
async function Streamed({
  load,
  render,
}: {
  load: () => Promise<unknown>;
  render: () => Promise<React.ReactNode> | React.ReactNode;
}) {
  await redirectIfSessionExpired(load);
  return redirectIfSessionExpired(async () => render());
}

function assertNever(value: never): never {
  throw new Error(`Unhandled Home block: ${JSON.stringify(value)}`);
}

/**
 * What stands in for a block that threw while being drawn: the block's own failed state, with the
 * copy and the list to open that its section uses, at the height of its skeleton.
 */
export function BlockFailed({
  block,
  now,
  departmentFilter,
}: {
  block: HomeBlock;
  now: Date;
  departmentFilter: boolean;
}) {
  const retry = <HomeRetry href={buildHomeHref(block.state)} StateLink={HomeStateLink} />;
  switch (block.id) {
    case "liveStrip":
      return (
        <LiveStrip
          load={HOME_UNAVAILABLE}
          variant={block.variant}
          showHammer={block.showHammer}
          now={now}
          retry={retry}
        />
      );
    case "kpiBand":
      return (
        <HomeKpiBandView
          block={block}
          state={block.state}
          load={HOME_UNAVAILABLE}
          now={now}
          Link={HomePageLink}
          StateLink={HomeStateLink}
        />
      );
    case "chartsRow":
      return (
        <HomeChartsRowView
          block={block}
          state={block.state}
          departmentFilter={departmentFilter}
          load={HOME_UNAVAILABLE}
          now={now}
          Link={HomePageLink}
          StateLink={HomeStateLink}
        />
      );
    case "needsYou":
      return <NeedsYou load={HOME_UNAVAILABLE} scope={block.scope} retry={retry} />;
    case "assigned":
      return <Assigned load={HOME_UNAVAILABLE} now={now} retry={retry} />;
    case "today":
      return <Today load={HOME_UNAVAILABLE} now={now} retry={retry} />;
    case "sales":
      return (
        <SalesBlock
          load={HOME_UNAVAILABLE}
          state={block.state}
          now={now}
          rows={block.rows}
          canCreate={block.canCreate}
          retry={retry}
        />
      );
    default:
      return assertNever(block);
  }
}

function Slot({
  block,
  skeleton,
  now,
  departmentFilter,
  resetKey,
  children,
}: {
  block: HomeBlock;
  skeleton: React.ReactNode;
  now: Date;
  departmentFilter: boolean;
  /** Changes with every request, so Try again clears a block's failure. */
  resetKey: number;
  children: React.ReactNode;
}) {
  return (
    <HomeBlockBoundary
      resetKey={resetKey}
      fallback={<BlockFailed block={block} now={now} departmentFilter={departmentFilter} />}
    >
      <Suspense fallback={skeleton}>{children}</Suspense>
    </HomeBlockBoundary>
  );
}

/**
 * The strip's skeleton waits for a count-only read of the listed live sales and is drawn only when
 * one is live, so a house with nothing live never sees a card appear and vanish. The count comes
 * from the sales reader, not from the saleroom's session count.
 */
export async function LiveStripGate({ block }: { block: HomeLiveStripBlock }) {
  const count = await redirectIfSessionExpired(() => block.liveCount());
  return (
    <LiveStripSkeleton
      variant={block.variant}
      liveSales={count.status === "ready" ? count.data : null}
    />
  );
}

export function HomeBlocks({ model, now }: { model: HomeModel; now: Date }) {
  const { state } = model;
  const assigned = model.blocks.find((block) => block.id === "assigned");
  const hasNeedsYou = model.blocks.some((block) => block.id === "needsYou");
  const nodes: React.ReactNode[] = [];
  const slot = {
    now,
    departmentFilter: model.departmentFilter,
    resetKey: now.getTime(),
  } as const;

  const assignedSlot = (block: HomeAssignedBlock) => (
    <Slot block={block} skeleton={<AssignedSkeleton />} {...slot}>
      <Streamed load={block.load} render={() => <AssignedSection block={block} now={now} />} />
    </Slot>
  );

  for (const block of model.blocks) {
    switch (block.id) {
      case "liveStrip":
        nodes.push(
          <Slot
            key={block.id}
            block={block}
            skeleton={
              <Suspense fallback={null}>
                <LiveStripGate block={block} />
              </Suspense>
            }
            {...slot}
          >
            <Streamed
              load={block.load}
              render={() => <LiveStripSection block={block} now={now} />}
            />
          </Slot>,
        );
        break;
      case "kpiBand":
        nodes.push(
          <Slot
            key={block.id}
            block={block}
            skeleton={<HomeKpiBandSkeleton block={block} state={state} StateLink={HomeStateLink} />}
            {...slot}
          >
            <Streamed
              load={block.load}
              render={() => (
                <HomeKpiBand
                  block={block}
                  state={state}
                  now={now}
                  Link={HomePageLink}
                  StateLink={HomeStateLink}
                />
              )}
            />
          </Slot>,
        );
        break;
      case "chartsRow":
        nodes.push(
          <Slot
            key={block.id}
            block={block}
            skeleton={
              <HomeChartsRowSkeleton
                block={block}
                state={state}
                departmentFilter={model.departmentFilter}
                Link={HomePageLink}
                StateLink={HomeStateLink}
              />
            }
            {...slot}
          >
            <Streamed
              load={block.load}
              render={() => (
                <HomeChartsRow
                  block={block}
                  state={state}
                  departmentFilter={model.departmentFilter}
                  now={now}
                  Link={HomePageLink}
                  StateLink={HomeStateLink}
                />
              )}
            />
          </Slot>,
        );
        break;
      case "needsYou":
        nodes.push(
          <NeedsYouRowLayout key={block.id}>
            <Slot block={block} skeleton={<NeedsYouSkeleton scope={block.scope} />} {...slot}>
              <Streamed load={block.load} render={() => <NeedsYouSection block={block} />} />
            </Slot>
            {assigned?.id === "assigned" ? assignedSlot(assigned) : null}
          </NeedsYouRowLayout>,
        );
        break;
      case "assigned":
        // Beside Needs you when the role has it; on its own when it does not.
        if (!hasNeedsYou) {
          nodes.push(<NeedsYouRowLayout key={block.id}>{assignedSlot(block)}</NeedsYouRowLayout>);
        }
        break;
      case "today":
        nodes.push(
          <Slot key={block.id} block={block} skeleton={<TodaySkeleton />} {...slot}>
            <Streamed load={block.load} render={() => <TodaySection block={block} now={now} />} />
          </Slot>,
        );
        break;
      case "sales":
        nodes.push(
          <Slot
            key={block.id}
            block={block}
            skeleton={<SalesBlockSkeleton block={block} now={now} />}
            {...slot}
          >
            <Streamed
              load={block.load}
              render={() => <SalesBlockSection block={block} now={now} />}
            />
          </Slot>,
        );
        break;
      default:
        assertNever(block);
    }
  }
  return <>{nodes}</>;
}
