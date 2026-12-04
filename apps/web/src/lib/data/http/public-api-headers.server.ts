import "server-only";

import { deriveSsrOrigin } from "@/lib/data/http/server-request-headers";
import { currentVisitorIpHeaders } from "@/lib/http/visitor-ip.server";

/**
 * Headers for a server-side call to a public, token-only API route made on a visitor's behalf: the
 * site's own origin, and the visitor's address so the API's per-address limits count the visitor
 * and not the web server (every visitor reaches the API from the same place).
 */
export async function publicApiHeaders(): Promise<Record<string, string>> {
  return { origin: await deriveSsrOrigin(), ...(await currentVisitorIpHeaders()) };
}
