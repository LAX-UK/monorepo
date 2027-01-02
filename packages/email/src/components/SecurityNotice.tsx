import { COLORS, FONT_STACK_BODY } from "@auction/branding";
import { Text } from "@react-email/components";
import type { ReactNode } from "react";
import { Button } from "./Button.js";
import { FactCard, type FactCardRow } from "./FactCard.js";
import { Layout } from "./Layout.js";
import { TextBlock } from "./TextBlock.js";
import { darkClass } from "./dark-mode.js";

export type SecurityNoticeProps = {
  preview: string;
  title: string;
  userName?: string | null | undefined;
  /** What happened, in plain sentences. */
  children: ReactNode;
  /** Europe/London time, already formatted by the sender. Left out for an email queued without one. */
  whenDisplay?: string | null | undefined;
  /** Browser and system label such as "Chrome on macOS"; omitted when the request had no user agent. */
  deviceLabel?: string | null | undefined;
  /** Rows shown above "When" and "Device", for example the old and new email address. */
  details?: FactCardRow[];
  /**
   * lax account security page, where the person can sign out everywhere and change their
   * password. Left out for an email queued without one, which then says where to look instead.
   */
  secureAccountUrl?: string | null | undefined;
  /**
   * A more specific first step than the security page, for notices where one list answers "was
   * this me?": it replaces the generic "Secure your account" paragraph and button.
   */
  review?: { text: string; label: string; href: string } | undefined;
};

/**
 * The one shape every lax account security email shares: what happened, when, on which device,
 * and a way to secure the account if it was not them. Keeping it in one place means a reader
 * learns where to look, and no notice can ship without the "this wasn't me" route.
 */
export function SecurityNotice({
  preview,
  title,
  userName,
  children,
  whenDisplay,
  deviceLabel,
  details = [],
  secureAccountUrl,
  review,
}: SecurityNoticeProps) {
  return (
    <Layout category="account" eyebrow="Security" header="account" preview={preview} title={title}>
      <TextBlock>Hi {userName || "there"},</TextBlock>
      {children}
      <FactCard
        rows={[
          ...details,
          { label: "When", value: whenDisplay },
          { label: "Device", value: deviceLabel },
        ]}
      />
      <Text className={darkClass("fg")} style={subheading}>
        If this wasn't you
      </Text>
      {review ? (
        <>
          <TextBlock>{review.text}</TextBlock>
          <Button href={review.href}>{review.label}</Button>
        </>
      ) : secureAccountUrl ? (
        <>
          <TextBlock>
            Secure your account straight away. You can sign out everywhere and change your password
            from your lax account security page.
          </TextBlock>
          <Button href={secureAccountUrl}>Secure your account</Button>
        </>
      ) : (
        <TextBlock>
          Secure your account straight away. Sign in to your lax account, open Security, then sign
          out everywhere and change your password.
        </TextBlock>
      )}
      <TextBlock>If this was you, there's nothing more to do.</TextBlock>
    </Layout>
  );
}

const subheading = {
  color: COLORS.ink,
  fontFamily: FONT_STACK_BODY,
  fontSize: "16px",
  fontWeight: 700,
  lineHeight: "24px",
  margin: "20px 0 6px",
};
