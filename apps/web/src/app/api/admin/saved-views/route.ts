import { listSavedViews } from "@/lib/admin/saved-views/list-saved-views.server";
import { type NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PRIVATE = { "Cache-Control": "private, no-store" };

/**
 * One admin list's saved views, read when the list opens. A GET rather than a server action:
 * a server action still running when staff click a row can leave that navigation stuck on the
 * old page, and reading views must never get in the way of moving between pages.
 */
export async function GET(request: NextRequest) {
  const result = await listSavedViews({ listKey: request.nextUrl.searchParams.get("listKey") });
  const status = result.ok ? 200 : (result.status ?? 500);
  return NextResponse.json(result, { status, headers: PRIVATE });
}
