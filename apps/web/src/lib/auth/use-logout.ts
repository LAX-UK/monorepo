"use client";

import { postAuthBroadcast } from "@/lib/auth/auth-broadcast";
import { preventFedcmSilentAccess } from "@/lib/auth/fedcm/prevent-silent-access.client";
import { useRefetchAppSession } from "@/lib/auth/use-refetch-app-session";
import { requestBffLogout } from "@/lib/data/http/auth-session.client";
import { clearClientActingLegalEntityId } from "@/lib/legal-entity/client-acting-context";
import { clearPendingEntityInviteAction } from "@/lib/legal-entity/pending-invite-cookie.actions";
import { clearTabAccountNotice } from "@/lib/navigation/account-notice-tab.client";
import { notify } from "@/lib/ui/notify";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

export type UseLogoutOptions = {
  /** e.g. close mobile drawer before navigating */
  onBeforeNavigate?: () => void;
  /** Post-sign-out navigation target (default `/`). */
  redirectTo?: string;
};

export function useLogout(options?: UseLogoutOptions) {
  const router = useRouter();
  const refetchSession = useRefetchAppSession();
  const { onBeforeNavigate, redirectTo = "/" } = options ?? {};
  const [pending, setPending] = useState(false);

  const logout = useCallback(async () => {
    onBeforeNavigate?.();
    setPending(true);
    try {
      await preventFedcmSilentAccess();
      const result = await requestBffLogout();
      if (!result.ok) {
        notify.error("Could not sign out");
        return;
      }
      postAuthBroadcast({ type: "signed-out" });
      await refetchSession();
      clearClientActingLegalEntityId();
      // The tab's own account notice goes with the account choice.
      clearTabAccountNotice();
      await clearPendingEntityInviteAction();
      if (result.redirectTo) {
        window.location.assign(result.redirectTo);
      } else {
        router.push(redirectTo);
        router.refresh();
      }
    } catch {
      notify.error("Could not sign out");
    } finally {
      setPending(false);
    }
  }, [onBeforeNavigate, redirectTo, refetchSession, router]);

  return { logout, pending };
}
