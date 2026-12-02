"use client";

import {
  browserLocalStorage,
  dismissCompleteAccountPrompt,
  isCompleteAccountPromptDismissed,
} from "@/lib/complete-account-dismissal";
import { MarketingCloseIcon } from "@auction/marketing-ui";
import { Button, Notice, TextLink } from "@auction/ui/lax";
import { useEffect, useState } from "react";

/**
 * "You're almost ready" prompt (Figma 930:14088). It renders after hydration, once storage
 * is read, so it is a quiet notice (`note` role) rather than an interruption.
 */
export function CompleteAccountBanner({ gapsKey, href }: { gapsKey: string; href: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(!isCompleteAccountPromptDismissed(browserLocalStorage(), gapsKey));
  }, [gapsKey]);

  if (!visible) return null;

  return (
    <Notice
      quiet
      tone="info"
      titleAs="h2"
      title="You're almost ready"
      actions={
        <>
          <TextLink href={href} className="inline-flex min-h-11 items-center font-semibold">
            Complete account
          </TextLink>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Close"
            onClick={() => {
              dismissCompleteAccountPrompt(browserLocalStorage(), gapsKey);
              setVisible(false);
            }}
          >
            <MarketingCloseIcon />
          </Button>
        </>
      }
    >
      Add a few more details to complete your account.
    </Notice>
  );
}
