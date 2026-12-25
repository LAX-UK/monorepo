import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { isSameOriginWrite } from "@/lib/security/fetch-metadata";
import { adminEnquiryReplyDraftSchema } from "@auction/validators";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const idSchema = z.string().uuid();

// The folder is named [reference] like its siblings, but this route takes the enquiry's UUID.
type Params = { params: Promise<{ reference: string }> };

/** The API's answer, passed on as it is: its status, its code or its data. Never the text back. */
async function relay(res: Response | null): Promise<NextResponse> {
  if (!res) return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  const body = (await res.json().catch(() => null)) as { data?: unknown; error?: unknown } | null;
  if (res.ok && body?.data !== undefined) {
    return NextResponse.json({ data: body.data }, { headers: NO_STORE });
  }
  const error = typeof body?.error === "string" ? body.error : "unavailable";
  return NextResponse.json({ error }, { status: res.ok ? 502 : res.status, headers: NO_STORE });
}

/**
 * The reply draft, kept as staff type. A route handler and not a server action on purpose: it is
 * called every second while typing and a server action would add its id to every page's scripts.
 * The Bid API is the check on who may (session and reply capability); this only passes the call on.
 */
export async function GET(_request: Request, { params }: Params) {
  const id = idSchema.safeParse((await params).reference);
  if (!id.success)
    return NextResponse.json({ error: "invalid" }, { status: 400, headers: NO_STORE });
  return relay(
    await authedServerFetch(`/admin/enquiries/${id.data}/reply-draft`).catch(() => null),
  );
}

export async function PUT(request: Request, { params }: Params) {
  // A write from this site's own page only: the session cookie alone would let another site call it.
  if (!isSameOriginWrite(request.headers, new URL(request.url).origin)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  const id = idSchema.safeParse((await params).reference);
  const draft = adminEnquiryReplyDraftSchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !draft.success) {
    return NextResponse.json({ error: "invalid" }, { status: 400, headers: NO_STORE });
  }
  return relay(
    await authedServerFetch(`/admin/enquiries/${id.data}/reply-draft`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft.data),
    }).catch(() => null),
  );
}
