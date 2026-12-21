import type { HomeBlock, HomeLiveStripBlock, HomeModel } from "@/lib/admin/home/home-model";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import { redirectIfSessionExpired } from "@/lib/admin/redirect-if-session-expired.server";
import { Notice } from "@auction/staff-ui";
import type * as React from "react";
import { Suspense } from "react";
import { AssignedSection, AssignedSkeleton } from "./assigned";
import { HomeBlockBoundary } from "./home-block-boundary";
import { HomeChartsRow, HomeChartsRowSkeleton } from "./home-charts-row";
import { HomeKpiBand, HomeKpiBandSkeleton } from "./home-kpi-band";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRetry } from "./home-retry";
import { LiveStripSection, LiveStripSkeleton } from "./live-strip";
import { NeedsYouSection, NeedsYouSkeleton } from "./needs-you";
import { NeedsYouRowLayout } from "./needs-you-row";
import { SalesBlockSection, SalesBlockSkeleton } from "./sales-block";
import { TodaySection, TodaySkeleton } from "./today";

/**
 * The blocks of Home, composed from the model: each one in its own boundary and its own Suspense,
 * so it streams in with a skeleton the size of what it becomes and fails on its own, with its own
 * Try again, while the rest of the page carries on. The model decides which blocks a person gets
 * and in what order; nothing here names a role.
 */

/** Runs a block's own read; an ended session sends the person to sign in instead of failing. */
async function Streamed({ render }: { render: () => Promise<React.ReactNode> | React.ReactNode }) {
  return redirectIfSessionExpired(async () => render());
}

/** What stands in for a block that threw while being drawn: the same words as a failed read. */
function BlockFailed({ block }: { block: HomeBlock }) {
  return (
    <Notice tone="danger" alert title={`${block.label} could not load`}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        The rest of Home is up to date.
        <HomeRetry href={buildHomeHref(block.state)} StateLink={HomeStateLink} />
      </span>
    </Notice>
  );
}

function Slot({
  block,
  skeleton,
  children,
}: {
  block: HomeBlock;
  skeleton: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <HomeBlockBoundary fallback={<BlockFailed block={block} />}>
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
  const nodes: React.ReactNode[] = [];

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
          >
            <Streamed render={() => <LiveStripSection block={block} now={now} />} />
          </Slot>,
        );
        break;
      case "kpiBand":
        nodes.push(
          <Slot
            key={block.id}
            block={block}
            skeleton={<HomeKpiBandSkeleton block={block} state={state} StateLink={HomeStateLink} />}
          >
            <Streamed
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
          >
            <Streamed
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
            <Slot block={block} skeleton={<NeedsYouSkeleton scope={block.scope} />}>
              <Streamed render={() => <NeedsYouSection block={block} />} />
            </Slot>
            {assigned?.id === "assigned" ? (
              <Slot block={assigned} skeleton={<AssignedSkeleton />}>
                <Streamed render={() => <AssignedSection block={assigned} now={now} />} />
              </Slot>
            ) : null}
          </NeedsYouRowLayout>,
        );
        break;
      case "today":
        nodes.push(
          <Slot key={block.id} block={block} skeleton={<TodaySkeleton />}>
            <Streamed render={() => <TodaySection block={block} now={now} />} />
          </Slot>,
        );
        break;
      case "sales":
        nodes.push(
          <Slot
            key={block.id}
            block={block}
            skeleton={<SalesBlockSkeleton block={block} now={now} />}
          >
            <Streamed render={() => <SalesBlockSection block={block} now={now} />} />
          </Slot>,
        );
        break;
      default:
        // Assigned to you is drawn beside Needs you.
        break;
    }
  }
  return <>{nodes}</>;
}
