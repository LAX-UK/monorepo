import { AuthLayout } from "@/components/auth/auth-layout";
import { UnsubscribeForm } from "@/components/auth/unsubscribe-form";
import { getUnsubscribePreview } from "@/lib/data/http/email-unsubscribe.server";
import { maskEmail } from "@/lib/format/mask-email";
import { ALERT_ROW_COPY } from "@/lib/notifications/alert-matrix-copy";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = metadataForPrivate(
  "Unsubscribe",
  "Update your LAX Bid email preferences.",
);

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string }>;
}) {
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  const preview = token ? await getUnsubscribePreview(token) : null;

  return (
    <div>
      <AuthLayout
        title={preview?.essential ? "This email stays on" : "Confirm unsubscribe"}
        description={
          preview?.essential
            ? "Some emails are essential service messages."
            : "Choose whether to update this email preference."
        }
      >
        {!token || !preview ? (
          <div className="flex flex-col gap-6">
            <Notice tone="danger" alert title="This link no longer works">
              This unsubscribe link is invalid or expired. Sign in to manage your notification
              preferences.
            </Notice>
            <ButtonLink Link={Link} variant="primary" href="/settings#alerts" prefetch>
              Manage preferences
            </ButtonLink>
          </div>
        ) : preview.essential ? (
          <div className="flex flex-col gap-6">
            <Notice tone="info" title="Why it stays on">
              {`The "${essentialEmailName(preview.notificationType)}" email is an essential service message: it keeps you from missing a bid or a payment, so it stays on. You can change your other email preferences in Settings.`}
            </Notice>
            <ButtonLink Link={Link} variant="primary" href="/settings#alerts" prefetch>
              Manage preferences
            </ButtonLink>
          </div>
        ) : (
          <div className="flex flex-col gap-8">
            <Notice tone="info" title="What will change">
              {preview.scope === "global"
                ? `You will stop receiving all non-essential email at ${maskEmail(preview.email)}.`
                : `You will stop receiving ${labelForNotification(preview.notificationType)} email at ${maskEmail(preview.email)}.`}
            </Notice>
            <UnsubscribeForm token={token} />
          </div>
        )}
      </AuthLayout>
    </div>
  );
}

/** The essential email's name as Settings shows it. */
function essentialEmailName(type: string | null): string {
  return type === "lot_won" ? ALERT_ROW_COPY.won.label : ALERT_ROW_COPY.outbid.label;
}

function labelForNotification(type: string | null): string {
  switch (type) {
    case "lot_ended_seller":
      return "seller lot ended";
    default:
      return "this type of";
  }
}
