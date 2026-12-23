import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeNeedsYouBlock } from "@/lib/admin/home/home-model";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import { ADMIN_WORKS_PATH } from "@/lib/navigation/admin-path";
import {
  type AttentionItem,
  AttentionList,
  ViewOnlyBadge,
  formatStaffNumber,
} from "@auction/staff-ui";
import type { LinkComponent } from "@auction/ui/lax/link";
import {
  HOME_ATTENTION_ROWS,
  HOME_QUEUE_COPY,
  type HomeQueueDto,
  type HomeSummaryDto,
  compareHomeQueues,
} from "@auction/validators";
import type * as React from "react";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRetry } from "./home-retry";
import { formatOldest } from "./work-sections-shared";

const TITLE = "Needs you";

function countedItem(queue: HomeQueueDto): AttentionItem {
  const oldest = formatOldest(queue.oldestAgeMinutes);
  return {
    id: queue.id,
    label: queue.label,
    count: queue.count,
    href: queue.href,
    tone: queue.tone,
    ...(oldest ? { oldest } : {}),
    ...(queue.legal ? { legal: true } : {}),
  };
}

/**
 * The queues as the kit's list takes them (H16): most urgent first, up to seven, each opening
 * exactly the list its count is the length of. The tone is the one the API computed from the
 * shared rule (H17), which is the one the menu badge uses, so a row and its badge never disagree.
 * The order is red, then amber, then the queues whose count could not be read (a dash: something
 * may be wrong there, so they sit above the calm ones), then neutral; the seven that fit are the
 * first seven of that.
 */
export function needsYouItems(summary: HomeSummaryDto): AttentionItem[] {
  const counted = [...summary.queues].sort(compareHomeQueues);
  const ofTone = (tone: HomeQueueDto["tone"]) =>
    counted.filter((queue) => queue.tone === tone).map(countedItem);
  const unreadable: AttentionItem[] = summary.unavailableQueues.map((id) => ({
    id,
    ...HOME_QUEUE_COPY[id],
    count: 0,
    unavailable: true,
  }));
  return [...ofTone("danger"), ...ofTone("warning"), ...unreadable, ...ofTone("neutral")].slice(
    0,
    HOME_ATTENTION_ROWS,
  );
}

/** "Your areas", or "Everyone's queues" with View only for Read-only (H23). */
function scopeLine(scope: HomeNeedsYouBlock["scope"]): React.ReactNode {
  return scope === "everyone" ? (
    <>
      Everyone's queues
      <ViewOnlyBadge />
    </>
  ) : (
    "Your areas"
  );
}

export type NeedsYouProps = {
  load: HomeLoad<HomeSummaryDto> | "loading";
  scope: HomeNeedsYouBlock["scope"];
  Link?: LinkComponent;
  retry?: React.ReactNode;
};

/**
 * Needs you (H16–H17, H23): the kit's AttentionList over the summary's queues, with "All 50 in
 * Works" under it. Every queue count is the menu's. The one component draws all three states, with
 * the same header; loading holds the list's size, and a failed read says so in the same card, at
 * the same height, with Try again.
 */
export function NeedsYou({ load, scope, Link = HomePageLink, retry }: NeedsYouProps) {
  const common = { title: TITLE, description: scopeLine(scope), Link } as const;
  if (load === "loading") return <AttentionList {...common} items={[]} state="loading" />;
  if (load.status === "forbidden") return null;
  // A summary that could not read the queues cannot say nothing needs anyone: that is a failure.
  if (load.status === "unavailable" || load.data.unavailable.includes("queues")) {
    return (
      <AttentionList
        {...common}
        items={[]}
        state="error"
        listName="Works"
        listProper
        listHref={ADMIN_WORKS_PATH}
        {...(retry ? { retry } : {})}
      />
    );
  }
  const summary = load.data;
  return (
    <AttentionList
      {...common}
      items={needsYouItems(summary)}
      allClear="Nothing needs you right now."
      {...(summary.queueTotal > 0
        ? {
            footer: {
              summary: `All ${formatStaffNumber(summary.queueTotal)} in Works`,
              actionLabel: "Open Works",
              href: ADMIN_WORKS_PATH,
            },
          }
        : {})}
    />
  );
}

export function NeedsYouSkeleton({ scope }: { scope: HomeNeedsYouBlock["scope"] }) {
  return <NeedsYou load="loading" scope={scope} />;
}

/** The streamed block: reads the summary on its own, so a failure here leaves the rest of Home alone. */
export async function NeedsYouSection({
  block,
  Link = HomePageLink,
  StateLink = HomeStateLink,
}: {
  block: HomeNeedsYouBlock;
  Link?: LinkComponent;
  StateLink?: LinkComponent;
}) {
  const load = await block.load();
  return (
    <NeedsYou
      load={load}
      scope={block.scope}
      Link={Link}
      retry={<HomeRetry href={buildHomeHref(block.state)} StateLink={StateLink} />}
    />
  );
}
