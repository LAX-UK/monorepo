"use client";

import { SendVerificationEmailButton } from "@/components/auth/send-verification-email-button";
import { AUTH_INLINE_LINK } from "@/lib/auth/auth-link-classes";
import type { SessionUser } from "@/lib/data/contracts";
import { laxAccountUrl } from "@/lib/lax-account-url";
import { isClientAreaPath } from "@/lib/navigation/client-routes";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

export function EmailStatusBanner({ user }: { user: SessionUser }) {
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);
  const dismissKey = useMemo(
    () =>
      `email-status:${user.id}:${String(user.emailStatusChangedAt ?? user.emailStatus ?? "ok")}`,
    [user.emailStatus, user.emailStatusChangedAt, user.id],
  );

  useEffect(() => {
    setDismissed(window.sessionStorage.getItem(dismissKey) === "1");
  }, [dismissKey]);

  if (dismissed) {
    return null;
  }

  if (user.emailStatus === "bounced" || user.emailStatus === "complained") {
    return (
      <BannerShell
        dismissKey={dismissKey}
        onDismiss={() => setDismissed(true)}
        tone="danger"
        title={
          <>
            We could not deliver email to your current address.{" "}
            <a href={laxAccountUrl("/account/profile")} className={AUTH_INLINE_LINK}>
              Update your email address
            </a>
            .
          </>
        }
      />
    );
  }

  if (user.emailVerified === false) {
    return (
      <BannerShell
        dismissKey={dismissKey}
        onDismiss={() => setDismissed(true)}
        tone="info"
        title="Verify your email to keep account recovery and bidding alerts working."
        action={
          <SendVerificationEmailButton
            email={user.email}
            next={
              pathname?.startsWith("/") &&
              !pathname.startsWith("//") &&
              (isClientAreaPath(pathname) || pathname.startsWith("/onboarding"))
                ? pathname
                : "/home"
            }
            label="Send a new link"
            className="min-h-11 shrink-0"
          />
        }
      />
    );
  }

  return null;
}

function BannerShell({
  title,
  action,
  dismissKey,
  onDismiss,
  tone,
}: {
  title: ReactNode;
  action?: ReactNode;
  dismissKey: string;
  onDismiss: () => void;
  tone: "danger" | "info";
}) {
  return (
    <Notice
      tone={tone}
      title={title}
      className="mb-6"
      actions={
        <>
          {action}
          <Button
            type="button"
            variant="ghost"
            size="icon-md"
            aria-label="Close"
            onClick={() => {
              window.sessionStorage.setItem(dismissKey, "1");
              onDismiss();
            }}
          >
            <X aria-hidden />
          </Button>
        </>
      }
    />
  );
}
