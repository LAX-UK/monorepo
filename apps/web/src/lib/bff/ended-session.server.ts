import "server-only";

import { getServerSessionUser } from "@/lib/data/http/session.server";
import { headers } from "next/headers";
import { getBffRedis } from "./redis.server";
import { readBidSessionIdFromStore } from "./session-cookie.constants";
import { BidBffSessionStore } from "./session-store.server";

/**
 * The cookies the browser sent. `cookies()` would already show the clearing that middleware adds
 * to a sign-in landing page, and with it lose the session this is asking about.
 */
function sentCookies(header: string) {
  const values = new Map(
    header.split(";").map((part) => {
      const [name = "", ...value] = part.trim().split("=");
      return [name, value.join("=")] as const;
    }),
  );
  return {
    get(name: string) {
      const value = values.get(name);
      return value ? { value } : undefined;
    },
  };
}

/**
 * True when this browser held a signed-in session that no longer works. A first visit has no
 * session cookie, signing out here clears it, and a sign-in that was started and left is still
 * pending, so none of those count. When the answer cannot be read it is "no": the sign-in page
 * then simply gives no reason.
 */
export async function bidSessionHasEnded(): Promise<boolean> {
  try {
    const sessionId = readBidSessionIdFromStore(sentCookies((await headers()).get("cookie") ?? ""));
    if (!sessionId || (await getServerSessionUser())) return false;
    const session = await new BidBffSessionStore(getBffRedis()).read(sessionId);
    return session?.kind !== "pending";
  } catch {
    return false;
  }
}
