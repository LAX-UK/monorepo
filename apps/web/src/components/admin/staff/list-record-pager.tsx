"use client";

import {
  ListRecordPager as KitListRecordPager,
  type ListRecordPagerModel,
} from "@auction/staff-ui";
import NextLink from "next/link";
import { useRouter } from "next/navigation";

/**
 * The kit's `ListRecordPager` bound to Next's link and router: Previous and Next through the list
 * a record was opened from ("‹ 3 of 50 ›", K and J).
 */
export function ListRecordPager({ pager, noun }: { pager: ListRecordPagerModel; noun: string }) {
  const router = useRouter();
  return (
    <KitListRecordPager
      pager={pager}
      noun={noun}
      Link={NextLink}
      navigate={(href) => router.push(href)}
    />
  );
}
