/**
 * A 303 whose Location is a path on this site, never an absolute URL. Behind the platform proxy a
 * route handler's `request.url` carries the container's internal address (0.0.0.0:3000), so a
 * redirect built from it sends the visitor to a dead page. A relative Location (RFC 9110) is
 * resolved by the browser against the address it actually used. `NextResponse.redirect` only takes
 * absolute URLs, so the response is built directly. Use this for same-site redirects in route
 * handlers; a test fails if a handler builds its redirect from the request URL instead.
 *
 * `path` is a site path such as "/unsubscribe"; `params` become its query string and `hash` its
 * fragment (without the leading "#").
 */
export function relativeSeeOther(
  path: string,
  options: { params?: Record<string, string | null | undefined>; hash?: string } = {},
): Response {
  const target = new URL(path, "http://relative.invalid");
  for (const [key, value] of Object.entries(options.params ?? {})) {
    if (value) target.searchParams.set(key, value);
  }
  if (options.hash) target.hash = options.hash;
  return new Response(null, {
    status: 303,
    headers: { location: `${target.pathname}${target.search}${target.hash}` },
  });
}
