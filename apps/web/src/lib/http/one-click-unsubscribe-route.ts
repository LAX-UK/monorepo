/** What the API said to a mail app's one-click unsubscribe. */
export type OneClickOutcome = "done" | "essential" | "invalid" | "unavailable";

/**
 * Reads the API's answer. A link that does not verify is "invalid"; anything else that is not a
 * success (a rate limit, a server error) is "unavailable", so the mail provider retries instead of
 * being told the link is bad.
 */
export function oneClickOutcomeOf(res: Pick<Response, "ok" | "status">): OneClickOutcome {
  if (res.ok) return "done";
  if (res.status === 409) return "essential";
  if (res.status === 400 || res.status === 404) return "invalid";
  return "unavailable";
}

const plain = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain" } });

/**
 * A GET redirect with a relative Location. Behind the platform proxy `req.url` carries the
 * container's internal address (0.0.0.0:3000), so an absolute target built from it sends readers
 * to a dead page. A relative Location (RFC 9110) is resolved by the browser against the address it
 * actually used. NextResponse.redirect only takes absolute URLs, so the response is built directly.
 */
function seeOther(pagePath: string, token: string | null): Response {
  const target = new URL(pagePath, "http://relative.invalid");
  if (token) target.searchParams.set("t", token);
  return new Response(null, {
    status: 303,
    headers: { location: `${target.pathname}${target.search}` },
  });
}

/**
 * The address in an email's unsubscribe link and its List-Unsubscribe header (RFC 8058).
 * Opening it never changes anything: a GET goes to the confirmation page, where a button does. A
 * mail app's one-click button POSTs here with no cookies and no page, so the signed token is the
 * only credential. Route handlers carry no CSRF check, so nothing else is relaxed for this POST.
 */
export function oneClickUnsubscribeRoute(options: {
  /** The page a GET goes to. */
  pagePath: string;
  /** Applies the token through the API; never throws. */
  apply: (token: string) => Promise<OneClickOutcome>;
}) {
  return {
    GET(req: Request): Response {
      return seeOther(options.pagePath, new URL(req.url).searchParams.get("t"));
    },
    async POST(req: Request): Promise<Response> {
      const fromQuery = new URL(req.url).searchParams.get("t");
      const form = fromQuery ? null : await req.formData().catch(() => null);
      const fromForm = form?.get("t");
      const token = fromQuery ?? (typeof fromForm === "string" ? fromForm : null);
      if (!token) return plain("Missing unsubscribe link", 400);
      switch (await options.apply(token)) {
        case "done":
          return plain("Unsubscribed", 200);
        case "essential":
          return plain("This is an essential service email and stays on", 409);
        case "invalid":
          return plain("Invalid unsubscribe link", 400);
        default:
          return plain("Unsubscribe is temporarily unavailable", 503);
      }
    },
  };
}
