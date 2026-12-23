"use client";

import { AuthSessionContext } from "@/lib/auth/auth-session-provider";
import { resolveViewerParticipation } from "@/lib/presenters/viewer-participation";
import { useContext } from "react";

/**
 * Whether the person looking may take part (bid) at all, for the surfaces that have no viewer
 * read of their own (home, search, artist and department grids, the lot page's rails, and the
 * quick look opened from any of them). It is the session the app already holds, under the rule
 * every viewer read uses (`resolveViewerParticipation`, as the sale page's `/me`): `false` for
 * staff, `true` for a client or a signed-out visitor (they may sign in), `null` while the session
 * is being read again (signing in or out), when no bid action is drawn yet.
 */
export function useViewerMayTakePart(): boolean | null {
  const session = useContext(AuthSessionContext);
  if (session?.pending) return null;
  return resolveViewerParticipation(session?.user ?? null).canParticipateAsBuyer;
}
