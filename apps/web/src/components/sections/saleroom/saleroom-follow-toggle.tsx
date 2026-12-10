"use client";

import { buildHostedLoginStartHref } from "@/lib/auth/hosted-login-start-href";
import { toggleSaleFollow } from "@/lib/data/http/sale-follow.client";
import { Button, type ButtonProps } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Bell, BellRing } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

type Props = {
  saleId: string;
  initialFollowing: boolean;
  isAuthenticated: boolean;
  /** Where signing in leads back to. */
  loginNextPath: string;
  /** The action's words before it is on; once on, the button reads "Following". */
  label?: string;
  /** The button's look: secondary unless a list asks for something quieter. */
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  /**
   * The sale's name, for a control that sits among other sales' ("Remind me about {sale}",
   * "Following {sale}"). Left out, the visible words are the name.
   */
  saleTitle?: string;
};

/** The control's accessible name: the visible words, then the sale they are about. */
function controlName(label: string, following: boolean, saleTitle: string | undefined) {
  if (!saleTitle) return undefined;
  return following ? `Following ${saleTitle}` : `${label} about ${saleTitle}`;
}

/**
 * Follow a sale to hear when it opens or closes. The bell is plain while a reminder is off and
 * rings once it is on; a visitor's reminder is never on, so a visitor sees the plain bell.
 */
export function SaleroomFollowToggle({
  saleId,
  initialFollowing,
  isAuthenticated,
  loginNextPath,
  label = "Follow sale",
  variant = "secondary",
  size,
  saleTitle,
}: Props) {
  const [following, setFollowing] = useState(initialFollowing);
  // The page is rendered signed out and learns who is looking afterwards (`/api/sales/:id/me`).
  useEffect(() => {
    setFollowing(initialFollowing);
  }, [initialFollowing]);
  const [busy, setBusy] = useState(false);

  const toggle = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await toggleSaleFollow(saleId, following);
      if (ok) setFollowing(!following);
    } finally {
      setBusy(false);
    }
  }, [busy, following, saleId]);

  if (!isAuthenticated) {
    return (
      <ButtonLink
        variant={variant}
        size={size}
        href={buildHostedLoginStartHref({ next: loginNextPath })}
        icon={<Bell aria-hidden />}
        aria-label={controlName(label, false, saleTitle)}
      >
        {label}
      </ButtonLink>
    );
  }

  return (
    <Button
      variant={variant}
      size={size}
      loading={busy}
      aria-pressed={following}
      aria-label={controlName(label, following, saleTitle)}
      icon={following ? <BellRing aria-hidden /> : <Bell aria-hidden />}
      onClick={() => void toggle()}
    >
      {following ? "Following" : label}
    </Button>
  );
}
