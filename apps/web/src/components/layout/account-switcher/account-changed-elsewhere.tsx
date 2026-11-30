"use client";

import {
  accountChangedElsewhere,
  onAccountSwitch,
} from "@/lib/legal-entity/account-switch-channel";
import { getClientActingLegalEntityId } from "@/lib/legal-entity/client-acting-context";
import {
  clearTabAccountNotice,
  leaveTabAccountNotice,
  readTabAccountNotice,
} from "@/lib/navigation/account-notice-tab.client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountNoticeLine } from "./account-notice";

type Props = {
  /** The account this page was rendered for; `null` renders nothing to keep in step. */
  renderedAccountId: string | null;
  /**
   * What this tab says once it has followed a switch to the rendered account ("You switched to
   * your personal account in another tab, …"); the server words it from the person's accounts.
   */
  followedMessage: string | null;
};

/**
 * Keeps an open tab honest after the person switches account in another one. The acting cookie
 * is shared, so this tab's next click would already act for the new account while the page still
 * named the old one. As soon as the person is looking at this tab (straight away when it is in
 * view, otherwise when they come back to it) it re-renders for the new account and, once that
 * render arrives, says why in one line, so the change is never silent.
 *
 * The tab keeps that line's marker for itself: the tab that switched may be loading its own page
 * at the same moment, and a marker in the shared notice cookie could be taken or replaced there.
 */
export function AccountChangedElsewhere({ renderedAccountId, followedMessage }: Props) {
  const router = useRouter();
  const [followedTo, setFollowedTo] = useState<string | null>(null);

  useEffect(() => {
    if (!renderedAccountId) return;
    const follow = (browserAccountId: string | null | undefined) => {
      if (!browserAccountId || !accountChangedElsewhere(renderedAccountId, browserAccountId)) {
        return;
      }
      leaveTabAccountNotice({ kind: "switched_elsewhere", accountId: browserAccountId });
      router.refresh();
    };
    const followWhenSeen = () => {
      if (document.visibilityState === "visible") follow(getClientActingLegalEntityId());
    };
    const unsubscribe = onAccountSwitch(followWhenSeen);
    document.addEventListener("visibilitychange", followWhenSeen);
    window.addEventListener("focus", followWhenSeen);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", followWhenSeen);
      window.removeEventListener("focus", followWhenSeen);
    };
  }, [renderedAccountId, router]);

  // The line shows on the render for the account this tab followed to, and only once. A marker
  // for another account waits: this tab's new render has not arrived yet.
  useEffect(() => {
    if (!renderedAccountId) return;
    const notice = readTabAccountNotice();
    if (notice?.kind !== "switched_elsewhere" || notice.accountId !== renderedAccountId) return;
    clearTabAccountNotice();
    setFollowedTo(renderedAccountId);
  }, [renderedAccountId]);

  if (!followedMessage || followedTo === null || followedTo !== renderedAccountId) return null;
  return <AccountNoticeLine key={followedTo} message={followedMessage} />;
}
