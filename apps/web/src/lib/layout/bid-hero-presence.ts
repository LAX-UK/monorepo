import { createHeroPresence } from "@auction/marketing-ui/header/hero-presence";

/**
 * Bid pages whose first section can be a full-bleed cover photograph the header sits over until
 * the page scrolls: Home, About, the selling pages (`/sell` and `/sell/*`) and a department's page
 * (`/departments/<slug>`). The route only says one is possible: the cover itself registers when it
 * is a photograph, so a plate or a type-only cover keeps the header solid.
 */
export const bidRouteMayHaveHero = (pathname: string): boolean =>
  pathname === "/" ||
  pathname === "/about" ||
  pathname === "/sell" ||
  pathname.startsWith("/sell/") ||
  pathname.startsWith("/departments/");

/**
 * The server renders the header solid, which reads on every page; it turns transparent once a
 * cover photograph has mounted, before the first paint of the transition.
 */
export const bidHeroPresence = createHeroPresence({ assumedOnServer: false });
