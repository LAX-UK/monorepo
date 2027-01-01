import { type ListRecordPagerModel, loadListRecordPager } from "@auction/staff-ui";
import type { RawSearchParams } from "../domain/list-url-state";
import { recordListOrigin } from "../domain/record-list.vm";
import { RECORD_LIST_SOURCES, type RecordKind } from "./record-list-sources";

/** A record page's place in the list it was opened from. */
export type RecordTrail = {
  /** The list the breadcrumbs lead back to; null to keep the page's own. */
  list: { label: string; href: string } | null;
  /** What the list holds, singular: "order" gives "Previous order". */
  noun: string;
  pager: ListRecordPagerModel | null;
};

const NOUN: Record<RecordKind, string> = {
  order: "order",
  artwork: "artwork",
  artist: "artist",
  client: "client",
  enquiry: "enquiry",
  application: "application",
  product: "product",
  question: "question",
  exhibition: "exhibition",
  story: "story",
  venue: "venue",
  page: "page",
  lead: "lead",
  task: "task",
  register: "artwork",
};

/**
 * The way back and the pager for a record, from its page's `?list=`. The list is read again with
 * the same view, search, filters, sort and page; a record no longer on it, or a list that cannot
 * be read, leaves the page without a pager.
 */
export async function loadRecordTrail(
  kind: RecordKind,
  currentId: string,
  searchParams: Promise<RawSearchParams>,
): Promise<RecordTrail> {
  const noun = NOUN[kind];
  const origin = recordListOrigin(await searchParams);
  const source =
    origin && Object.hasOwn(RECORD_LIST_SOURCES, origin.via)
      ? RECORD_LIST_SOURCES[origin.via]
      : undefined;
  if (!origin || source?.opens !== kind) return { list: null, noun, pager: null };
  const pager = await loadListRecordPager({
    listQuery: origin.listQuery,
    currentId,
    recordHref: source.recordHref,
    loadIds: () => source.loadIds(origin.search),
  });
  return { list: { label: source.label, href: `/${origin.via}${origin.suffix}` }, noun, pager };
}
