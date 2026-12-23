import { forwardAlertSignup } from "@/lib/data/http/alerts.server";
import { relativeSeeOther } from "@/lib/http/relative-redirect";
import {
  COVER_ALERTS_PARAM,
  type CoverAlertsOutcome,
  HOME_ALERTS_ANCHOR,
  parseAlertSignupSource,
} from "@/lib/marketing-cover/cover-alerts-outcome";
import { alertSignupSchema } from "@auction/validators";

/** Sends the visitor back to the alerts band with the outcome, so the sign-up works without script. */
function backToBand(outcome: CoverAlertsOutcome): Response {
  return relativeSeeOther("/", {
    params: { [COVER_ALERTS_PARAM]: outcome },
    hash: HOME_ALERTS_ANCHOR,
  });
}

/** The email fields on the home page post here as plain forms. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const parsed = alertSignupSchema.safeParse({
    email: form?.get("email"),
    source: parseAlertSignupSource(form?.get("source")),
  });
  if (!parsed.success) return backToBand("invalid");
  const res = await forwardAlertSignup({
    email: parsed.data.email,
    source: parsed.data.source ?? "web_home_cover",
  });
  if (res.status === 429) return backToBand("limited");
  return backToBand(res.ok ? "submitted" : "failed");
}
