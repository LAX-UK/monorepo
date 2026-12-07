import { COLORS } from "@auction/branding";
import { Link } from "@react-email/components";
import { FactCard } from "../components/FactCard.js";
import { Layout } from "../components/Layout.js";
import { TextBlock } from "../components/TextBlock.js";
import type { TemplateVarsByName } from "../types.js";

export const subject = (vars: TemplateVarsByName["saleroom-session-open-admin-notice"]) =>
  `This room session is still open: ${vars.saleTitle}`;

/**
 * Tells staff that a saleroom session is still open after its sale should have ended and nothing
 * has happened in the room for hours. Lots still open will not close on their timer until the
 * session is closed. Nothing is closed automatically.
 */
export default function SaleroomSessionOpenAdminNoticeEmail(
  vars: TemplateVarsByName["saleroom-session-open-admin-notice"],
) {
  const { recipientFirstName, saleTitle, idleHours, saleEndDisplay, sessionStatus, consoleUrl } =
    vars;
  return (
    <Layout
      category="alert"
      eyebrow="Saleroom"
      preview={`The room session for ${saleTitle} is still open`}
      title="This room session is still open"
    >
      <TextBlock>Hello {recipientFirstName ?? "team"},</TextBlock>
      <TextBlock>
        Nothing has happened in the room for {idleHours} hours and the sale was due to end at{" "}
        {saleEndDisplay}. Lots still open will not close on their timer until the session is closed.
        It has not been closed for you.
      </TextBlock>
      <FactCard
        rows={[
          { label: "Sale", value: saleTitle },
          { label: "Session", value: sessionStatus === "paused" ? "Paused" : "Live" },
        ]}
      />
      <TextBlock>
        <Link href={consoleUrl} style={{ color: COLORS.link, textDecoration: "underline" }}>
          Open the clerk console to close the session
        </Link>
      </TextBlock>
    </Layout>
  );
}
