import { Button } from "../components/Button.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = "You're invited to lax bid";

export default function InviteEmail({
  inviteUrl,
  inviterName,
  inviteeEmail,
  role,
  staffRole,
  expiresAt,
}: TemplateVarsByName["invite"]) {
  const roleLine =
    role === "staff" && staffRole
      ? ` as staff (${staffRole.replace(/_/g, " ")})`
      : role
        ? ` as ${role}`
        : "";
  return (
    <Layout
      category="account"
      eyebrow="Invitation"
      preview="Accept your lax bid invitation."
      title="You're invited"
    >
      <TextBlock>Hi {inviteeEmail},</TextBlock>
      <TextBlock>
        {inviterName || "The lax bid team"} invited you to join lax bid
        {roleLine}.
      </TextBlock>
      <Button href={inviteUrl}>Accept invitation</Button>
      {expiresAt ? <TextBlock>This invitation expires {expiresAt}.</TextBlock> : null}
    </Layout>
  );
}
