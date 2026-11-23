import "server-only";

import { listQueryFromRecord } from "@auction/staff-ui";
import { headers } from "next/headers";

/**
 * The list a record page was opened from (`?list=`), read from the request (middleware passes
 * the search to admin pages), so a layout can read it too.
 */
export async function requestListQuery(): Promise<string | null> {
  const requestHeaders = await headers();
  return listQueryFromRecord(requestHeaders.get("x-search") ?? "");
}
