import { unsubscribeOneClick } from "@/lib/data/http/email-unsubscribe.server";
import { oneClickUnsubscribeRoute } from "@/lib/http/one-click-unsubscribe-route";

const route = oneClickUnsubscribeRoute({
  pagePath: "/unsubscribe",
  apply: unsubscribeOneClick,
});

export const GET = route.GET;
export const POST = route.POST;
