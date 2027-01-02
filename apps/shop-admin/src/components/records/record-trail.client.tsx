"use client";

import type { RecordTrail } from "@/server/application/load-record-trail";
import { ListRecordPager, type StaffLinkComponent, confirmDiscardChanges } from "@auction/staff-ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, createContext, useContext } from "react";

const NextLink: StaffLinkComponent = Link;

const RecordTrailContext = createContext<RecordTrail | null>(null);

/** Gives a record page's breadcrumbs the list it was opened from. */
export function RecordTrailProvider({
  trail,
  children,
}: {
  trail: RecordTrail;
  children: ReactNode;
}) {
  return <RecordTrailContext.Provider value={trail}>{children}</RecordTrailContext.Provider>;
}

/** The page's place in its list; null outside a record page. */
export function useRecordTrail(): RecordTrail | null {
  return useContext(RecordTrailContext);
}

/**
 * "‹ 3 of 50 ›" with K and J. A click on it is held by the unsaved-changes guard like any other
 * link; the keys ask the same question before they move.
 */
export function RecordTrailPager({ trail }: { trail: RecordTrail }) {
  const router = useRouter();
  if (!trail.pager) return null;
  return (
    <ListRecordPager
      pager={trail.pager}
      noun={trail.noun}
      Link={NextLink}
      navigate={(href) => {
        void confirmDiscardChanges().then((leave) => {
          if (leave) router.push(href);
        });
      }}
    />
  );
}
