import {
  BOOKS_CONNECTED,
  booksCallbackErrorCode,
  booksCallbackErrorParam,
} from "@/lib/admin/finance/books-callback-error";
import { BOOKS_INTEGRATION_PATH } from "@/lib/admin/finance/books-connection.vm";
import { isStaffStepUpResponse } from "@/lib/auth/step-up/staff-step-up.server";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { getSiteUrl } from "@/lib/site-url";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/** Back to Finance › Integrations › Zoho Books. This route keeps its path: it is the redirect URI registered with Zoho. */
function accountingUrl(books: string): URL {
  const url = new URL(BOOKS_INTEGRATION_PATH, getSiteUrl());
  url.searchParams.set("books", books);
  return url;
}

/** The API's fixed error code, if its body has one; its text is never used. */
async function apiErrorCode(res: Response): Promise<string | null> {
  try {
    const body = (await res.clone().json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

/**
 * Where Zoho sends the person back. Only `code` and `state` are read (Zoho adds other parameters,
 * such as the accounts server, which are ignored: the API only ever talks to its configured
 * host). Neither is logged or put in the redirect.
 */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  if (!code || !state) {
    return NextResponse.redirect(accountingUrl(booksCallbackErrorParam("missing_code")));
  }

  const res = await authedServerFetch("/admin/finance/integrations/books/oauth/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state, code }),
  });

  if (!res.ok) {
    const apiCode = await apiErrorCode(res);
    const failure = booksCallbackErrorCode({
      status: res.status,
      apiCode,
      stepUpRequired: await isStaffStepUpResponse(res),
    });
    console.error("[books-callback] connection failed", {
      status: res.status,
      code: failure,
    });
    return NextResponse.redirect(accountingUrl(booksCallbackErrorParam(failure)));
  }
  return NextResponse.redirect(accountingUrl(BOOKS_CONNECTED));
}
