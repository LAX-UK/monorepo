"use client";

import type { LinkComponent } from "@auction/ui/lax";
import type { ListRecordPagerModel } from "../data/list-record.js";
import { RecordPager } from "./record-pager.js";

/**
 * Previous and Next through the list a record was opened from ("‹ 3 of 50 ›", K and J), keeping
 * the list's query on each record so the list comes back as it was. Pass the model from
 * `listRecordPager` or `loadListRecordPager`, and the app's link and navigation.
 */
export function ListRecordPager({
  pager,
  noun,
  Link,
  navigate,
}: {
  pager: ListRecordPagerModel;
  /** What the list holds, singular: "lot" gives "Previous lot". */
  noun: string;
  Link: LinkComponent;
  /** Client-side navigation for the J and K keys (e.g. `router.push`). */
  navigate: (href: string) => void;
}) {
  return (
    <RecordPager
      position={pager.position}
      total={pager.total}
      previousHref={pager.previousHref}
      nextHref={pager.nextHref}
      listQuery={pager.listQuery}
      noun={noun}
      Link={Link}
      navigate={navigate}
    />
  );
}
