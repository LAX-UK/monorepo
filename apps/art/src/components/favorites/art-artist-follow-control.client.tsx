"use client";

import {
  followEmailsStateAction,
  turnOnFollowEmailsAction,
} from "@/lib/favorites/art-favorites-actions.server";
import type { ArtFavoriteAuth } from "@/lib/favorites/favorite-auth";
import { cn } from "@auction/ui";
import { Button } from "@auction/ui/lax/button";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { NoticeLive } from "@auction/ui/lax/notice-live";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArtArtistFollowButton } from "./art-artist-follow-button.client";

export type ArtArtistFollowControlProps = {
  slug: string;
  name: string;
  initialFollowing: boolean;
  /** Whether emails about followed artists are on; null when that is not known. */
  initialEmailsOn: boolean | null;
  /** The person stopped all alerts; known on page load, so the line is right before any press. */
  initialStopped?: boolean;
  auth: ArtFavoriteAuth;
  /** lax account's Email alerts page, where these emails are managed. */
  manageHref: string;
  className?: string;
};

/**
 * The Follow button with what following means for email: while you follow, a line says emails
 * arrive and where to manage them, or that they are off with a way to turn them on. Stopping
 * the emails never needs an unfollow; Manage opens lax account, where each product's alerts live.
 */
export function ArtArtistFollowControl({
  slug,
  name,
  initialFollowing,
  initialEmailsOn,
  initialStopped = false,
  auth,
  manageHref,
  className,
}: ArtArtistFollowControlProps) {
  const [following, setFollowing] = useState(initialFollowing);
  const [emailsOn, setEmailsOn] = useState(initialEmailsOn);
  const [stopped, setStopped] = useState(initialStopped);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const first = useRef(true);

  // Following switches the emails on for a verified address; ask what happened rather than guess.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!following) return;
    let cancelled = false;
    void followEmailsStateAction()
      .then((state) => {
        if (cancelled) return;
        setEmailsOn(state.on);
        setStopped(state.stopped);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [following]);

  const turnOn = () =>
    startTransition(async () => {
      setError(null);
      const outcome = await turnOnFollowEmailsAction().catch(
        () =>
          ({
            ok: false,
            message: "We couldn't turn emails on just now. Try again shortly.",
          }) as const,
      );
      if (outcome.ok) setEmailsOn(true);
      else setError(outcome.message);
    });

  return (
    <>
      <ArtArtistFollowButton
        slug={slug}
        name={name}
        initialFollowing={initialFollowing}
        auth={auth}
        onActiveChange={setFollowing}
        {...(className ? { className } : {})}
      />
      {following && emailsOn !== null ? (
        <p
          data-testid="art-artist-follow-emails"
          aria-live="polite"
          className={cn("basis-full text-sm leading-6 text-inherit")}
        >
          {emailsOn ? (
            <>
              You follow {name}. We&apos;ll email you when new works arrive.{" "}
              <InlineTextLink href={manageHref} className="font-medium">
                Manage
              </InlineTextLink>
            </>
          ) : stopped ? (
            <>
              You stopped all alerts, so we won&apos;t email you about this artist.{" "}
              <InlineTextLink href={manageHref} className="font-medium">
                Turn alerts back on in lax account
              </InlineTextLink>
            </>
          ) : (
            <>
              Emails about followed artists are off.{" "}
              <Button
                variant="link"
                className="inline"
                type="button"
                onClick={turnOn}
                disabled={pending}
              >
                {pending ? "Turning on…" : "Turn on"}
              </Button>
            </>
          )}
        </p>
      ) : null}
      <NoticeLive assertive className="basis-full text-sm leading-6 text-inherit">
        {error ? <p>{error}</p> : null}
      </NoticeLive>
    </>
  );
}
