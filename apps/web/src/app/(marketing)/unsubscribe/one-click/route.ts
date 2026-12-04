import { unsubscribeOneClick } from "@/lib/data/http/email-unsubscribe.server";
import { NextResponse } from "next/server";

/**
 * The address in optional emails and their List-Unsubscribe header. Opening it never changes
 * anything: a GET goes to the confirmation page, where a button does. A mail app's one-click button
 * POSTs here (RFC 8058) with no cookies and no page, so the token is the only credential and the
 * switch-off is applied by the API. Route handlers carry no CSRF check, so nothing else is relaxed
 * for this one POST.
 */
export function GET(req: Request) {
  const target = new URL("/unsubscribe", req.url);
  const token = new URL(req.url).searchParams.get("t");
  if (token) target.searchParams.set("t", token);
  return NextResponse.redirect(target, 303);
}

const plain = (body: string, status: number) =>
  new NextResponse(body, { status, headers: { "content-type": "text/plain" } });

export async function POST(req: Request) {
  const fromQuery = new URL(req.url).searchParams.get("t");
  const form = fromQuery ? null : await req.formData().catch(() => null);
  const fromForm = form?.get("t");
  const token = fromQuery ?? (typeof fromForm === "string" ? fromForm : null);
  if (!token) return plain("Missing unsubscribe link", 400);
  switch (await unsubscribeOneClick(token)) {
    case "done":
      return plain("Unsubscribed", 200);
    case "essential":
      return plain("This is an essential service email and stays on", 409);
    default:
      return plain("Invalid unsubscribe link", 400);
  }
}
