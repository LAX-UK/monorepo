/**
 * The page for a person who may not open it, on the kit's import path. It is the older
 * `access-denied-state` with today's props and copy (the lock drawing, "You don't have access to
 * Payouts", who can open it), so the six apps that import the older module move without a visible
 * change.
 */
export {
  AccessDeniedState,
  accessDeniedLine,
  accessDeniedTitle,
} from "../components/ui/access-denied-state.js";
export type { AccessDeniedStateProps } from "../components/ui/access-denied-state.js";
