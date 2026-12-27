import { HOME_UNAVAILABLE } from "@/lib/admin/home/home-load";
import type { HomeBlock, HomeLiveStripBlock, HomeModel } from "@/lib/admin/home/home-model";
import { HOME_REFRESH_EVERY_MS } from "@/lib/admin/home/home-refresh-plan";
import type { RefreshHomeBlock } from "@/lib/admin/home/home-refresh-result";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import { redirectIfSessionExpired } from "@/lib/admin/redirect-if-session-expired.server";
import type * as React from "react";
import { Suspense } from "react";
import { Assigned, AssignedSkeleton } from "./assigned";
import { HomeBlockBoundary } from "./home-block-boundary";
import { homeBlockSection } from "./home-block-section";
import { HomeChartsRowSkeleton, HomeChartsRowView } from "./home-charts-row";
import { HomeKpiBandSkeleton, HomeKpiBandView } from "./home-kpi-band";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRefreshZone } from "./home-refresh-zone";
import { HomeRetry } from "./home-retry";
import { LiveStrip, LiveStripSkeleton } from "./live-strip";
import { NeedsYou, NeedsYouSkeleton } from "./needs-you";
import { NeedsYouRowLayout } from "./needs-you-row";
import { SalesBlock, SalesBlockSkeleton } from "./sales-block";
import { Today, TodaySkeleton } from "./today";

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

/** A block in its own boundary and Suspense: the page streams it, and a refresh draws it again. */
export function HomeBlockFrame({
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

export function HomeBlocks({
  model,
  now,
  refresh,
}: {
  model: HomeModel;
  now: Date;
  /** Draws one block again; each block keeps itself fresh with it (H25). */
  refresh: RefreshHomeBlock;
}) {
  const { state } = model;
  const assigned = model.blocks.find((block) => block.id === "assigned");
  const hasNeedsYou = model.blocks.some((block) => block.id === "needsYou");
  const frame = { now, departmentFilter: model.departmentFilter, resetKey: now.getTime() } as const;

  /** The block as streamed: its own read, its own skeleton, kept fresh on its own timer. */
  const slot = (block: HomeBlock, skeleton: React.ReactNode) => (
    <HomeRefreshZone
      key={block.id}
      blockId={block.id}
      state={block.state}
      everyMs={HOME_REFRESH_EVERY_MS[block.id]}
      nowMs={now.getTime()}
      refresh={refresh}
    >
      <HomeBlockFrame block={block} skeleton={skeleton} {...frame}>
        <Streamed
          load={block.load}
          render={() => homeBlockSection(block, { now, departmentFilter: model.departmentFilter })}
        />
      </HomeBlockFrame>
    </HomeRefreshZone>
  );

  const nodes: React.ReactNode[] = [];
  for (const block of model.blocks) {
    switch (block.id) {
      case "liveStrip":
        nodes.push(
          slot(
            block,
            <Suspense fallback={null}>
              <LiveStripGate block={block} />
            </Suspense>,
          ),
        );
        break;
      case "kpiBand":
        nodes.push(
          slot(
            block,
            <HomeKpiBandSkeleton block={block} state={state} StateLink={HomeStateLink} />,
          ),
        );
        break;
      case "chartsRow":
        nodes.push(
          slot(
            block,
            <HomeChartsRowSkeleton
              block={block}
              state={state}
              departmentFilter={model.departmentFilter}
              Link={HomePageLink}
              StateLink={HomeStateLink}
            />,
          ),
        );
        break;
      case "needsYou":
        nodes.push(
          <NeedsYouRowLayout key={block.id}>
            {slot(block, <NeedsYouSkeleton scope={block.scope} />)}
            {assigned?.id === "assigned" ? slot(assigned, <AssignedSkeleton />) : null}
          </NeedsYouRowLayout>,
        );
        break;
      case "assigned":
        // Beside Needs you when the role has it; on its own when it does not.
        if (!hasNeedsYou) {
          nodes.push(
            <NeedsYouRowLayout key={block.id}>
              {slot(block, <AssignedSkeleton />)}
            </NeedsYouRowLayout>,
          );
        }
        break;
      case "today":
        nodes.push(slot(block, <TodaySkeleton />));
        break;
      case "sales":
        nodes.push(slot(block, <SalesBlockSkeleton block={block} now={now} />));
        break;
      default:
        assertNever(block);
    }
  }
  return <>{nodes}</>;
}
