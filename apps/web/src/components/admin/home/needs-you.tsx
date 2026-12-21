import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeNeedsYouBlock } from "@/lib/admin/home/home-model";
import { ADMIN_WORKS_PATH } from "@/lib/navigation/admin-path";
import {
  type AttentionItem,
  AttentionList,
  HomePieceError,
  Section,
  Skeleton,
  type StaffLinkComponent,
  ViewOnlyBadge,
  formatStaffNumber,
} from "@auction/staff-ui";
import { HOME_ATTENTION_ROWS, type HomeSummaryDto, compareHomeQueues } from "@auction/validators";
import NextLink from "next/link";
import type * as React from "react";
import { NEEDS_YOU_QUEUE_FALLBACK } from "./needs-you-unavailable";
import { WorkSectionRetry } from "./work-sections-retry";
import { formatOldest } from "./work-sections-shared";

const TITLE = "Needs you";

/** The rows a skeleton, and a failed read, hold: what a typical list is, so the card keeps its size. */
export const NEEDS_YOU_PLACEHOLDER_ROWS = 5;

/**
 * The queues as the kit's list takes them (H16): most urgent first, up to seven, each opening
 * exactly the list its count is the length of. The tone is the one the API computed from the
 * shared rule (H17), which is the one the menu badge uses, so a row and its badge never disagree.
 * A queue whose count could not be read keeps a row with a dash, after the counted ones; those
 * rows are always shown, and the counted ones fill the remaining places.
 */
export function needsYouItems(summary: HomeSummaryDto): AttentionItem[] {
  const unavailable: AttentionItem[] = summary.unavailableQueues
    .slice(0, HOME_ATTENTION_ROWS)
    .map((id) => ({
      id,
      label: NEEDS_YOU_QUEUE_FALLBACK[id].label,
      href: NEEDS_YOU_QUEUE_FALLBACK[id].href,
      count: 0,
      unavailable: true,
    }));
  const counted: AttentionItem[] = [...summary.queues]
    .sort(compareHomeQueues)
    .slice(0, HOME_ATTENTION_ROWS - unavailable.length)
    .map((queue) => {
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
    });
  return [...counted, ...unavailable];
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
  Link?: StaffLinkComponent;
  retry?: React.ReactNode;
};

/** The list's own geometry: rows of 44px and a 44px footer, so the card does not change size. */
const BODY_HEIGHT = "min-h-66";

function RowSkeletons({ rows }: { rows: number }) {
  return (
    <ul aria-hidden className={`divide-y divide-staff-line-subtle ${BODY_HEIGHT}`}>
      {Array.from({ length: rows }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
        <li key={index} className="flex min-h-11 items-center gap-3 px-4 py-2.5">
          <Skeleton className="h-6 w-8 shrink-0" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </li>
      ))}
      <li className="flex min-h-11 items-center px-4 py-2">
        <Skeleton className="h-4 w-24" />
      </li>
    </ul>
  );
}

/**
 * Needs you (H16–H17, H23): the kit's AttentionList over the summary's queues, with "All 50 in
 * Works" under it. Every queue count is the menu's. Loading holds the list's size; a failed read
 * says so in the same card, at the same height, with Try again.
 */
export function NeedsYou({
  load,
  scope,
  Link = NextLink as unknown as StaffLinkComponent,
  retry,
}: NeedsYouProps) {
  const description = scopeLine(scope);
  if (load === "loading") {
    return (
      <div aria-busy="true">
        <Section title={TITLE} description={description} bodyClassName="p-0">
          <RowSkeletons rows={NEEDS_YOU_PLACEHOLDER_ROWS} />
        </Section>
      </div>
    );
  }
  if (load.status === "forbidden") return null;
  // A summary that could not read the queues cannot say nothing needs anyone: that is a failure.
  if (load.status === "unavailable" || load.data.unavailable.includes("queues")) {
    return (
      <Section title={TITLE} description={description} bodyClassName="p-0">
        <HomePieceError
          title={TITLE}
          listName="Works"
          listHref={ADMIN_WORKS_PATH}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightClassName={BODY_HEIGHT}
        />
      </Section>
    );
  }
  const summary = load.data;
  const items = needsYouItems(summary);
  return (
    <AttentionList
      title={TITLE}
      description={description}
      items={items}
      Link={Link}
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
export async function NeedsYouSection({ block }: { block: HomeNeedsYouBlock }) {
  const load = await block.load();
  return <NeedsYou load={load} scope={block.scope} retry={<WorkSectionRetry />} />;
}
