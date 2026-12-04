import { stopAlertsOneClick } from "@/lib/data/http/alerts.server";
import { oneClickUnsubscribeRoute } from "@/lib/http/one-click-unsubscribe-route";

/**
 * The address in every alert email and its List-Unsubscribe header. A GET goes to the stop page; a
 * mail app's one-click POST stops every alert topic for the address (see the shared route).
 */
const route = oneClickUnsubscribeRoute({
  pagePath: "/alerts/stop",
  apply: stopAlertsOneClick,
});

export const GET = route.GET;
export const POST = route.POST;
