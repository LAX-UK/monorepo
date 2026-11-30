/** Headers a proxy sets; none of them belongs on a call the issuer makes to itself. */
const FORWARDING_HEADERS = [
  "forwarded",
  "x-forwarded-host",
  "x-forwarded-port",
  "x-forwarded-proto",
];

/** The issuer's own sign-out for the cookie this request carries, as a same-origin call. */
export function signOutRequest(request: Request, signOutUrl: string): Request {
  const url = new URL(signOutUrl);
  const headers = new Headers(request.headers);
  for (const name of FORWARDING_HEADERS) headers.delete(name);
  headers.set("origin", url.origin);
  headers.set("sec-fetch-site", "same-origin");
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return new Request(url, { method: "POST", headers, body: "{}" });
}
