import type { HomeBlock } from "@/lib/admin/home/home-model";
import type * as React from "react";
import { AssignedSection } from "./assigned";
import { HomeChartsRow } from "./home-charts-row";
import { HomeKpiBand } from "./home-kpi-band";
import { HomePageLink, HomeStateLink } from "./home-link";
import { LiveStripSection } from "./live-strip";
import { NeedsYouSection } from "./needs-you";
import { SalesBlockSection } from "./sales-block";
import { TodaySection } from "./today";

function assertNever(value: never): never {
  throw new Error(`Unhandled Home block: ${JSON.stringify(value)}`);
}

/**
 * One block as the page draws it once its data is in: the page streams it the first time and the
 * refresh draws it again with the same function, so a refreshed block is the block it replaces.
 */
export function homeBlockSection(
  block: HomeBlock,
  context: { now: Date; departmentFilter: boolean },
): React.ReactNode {
  const { now, departmentFilter } = context;
  switch (block.id) {
    case "liveStrip":
      return <LiveStripSection block={block} now={now} />;
    case "kpiBand":
      return (
        <HomeKpiBand
          block={block}
          state={block.state}
          now={now}
          Link={HomePageLink}
          StateLink={HomeStateLink}
        />
      );
    case "chartsRow":
      return (
        <HomeChartsRow
          block={block}
          state={block.state}
          departmentFilter={departmentFilter}
          now={now}
          Link={HomePageLink}
          StateLink={HomeStateLink}
        />
      );
    case "needsYou":
      return <NeedsYouSection block={block} />;
    case "assigned":
      return <AssignedSection block={block} now={now} />;
    case "today":
      return <TodaySection block={block} now={now} />;
    case "sales":
      return <SalesBlockSection block={block} now={now} />;
    default:
      return assertNever(block);
  }
}
