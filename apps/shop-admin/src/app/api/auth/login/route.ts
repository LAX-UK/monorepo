import { safeReturnTo } from "@/lib/safe-return-to";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SHOP_ADMIN_LOGIN_COOKIE } from "../../../../lib/session-cookie";
import { getShopAdminContainer } from "../../../../server/container";

/**
 * Starts a staff sign-in. `reauth=1` is the step-up's "Sign in again": Identity is asked for a
 * fresh sign-in (`prompt=login`, `max_age=0`), and the callback accepts only a sign-in made after
 * this request.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"));
  const reauth = url.searchParams.get("reauth") === "1";
  const container = getShopAdminContainer();
  const { authorizeUrl, pending } = container.startStaffLogin({
    config: container.config,
    returnTo,
    ...(reauth ? { reauth: true } : {}),
  });
  const cookieStore = await cookies();
  cookieStore.set(SHOP_ADMIN_LOGIN_COOKIE, JSON.stringify(pending), {
    httpOnly: true,
    secure: container.config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(authorizeUrl);
}
