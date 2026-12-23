import { VIEWER_ZONE_COOKIE, buildViewerZoneScript } from "@auction/datetime";
import { cookieName } from "@auction/identity-contracts/cookie-names";

/** Inline viewer-zone bootstrap; must match bytes in ViewerZoneInit and the CSP hash in middleware. */
export const VIEWER_ZONE_INIT_SNIPPET = buildViewerZoneScript(
  undefined,
  cookieName(VIEWER_ZONE_COOKIE),
);
