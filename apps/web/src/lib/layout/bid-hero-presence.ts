import { createHeroPresence } from "@auction/marketing-ui/header/hero-presence";

/**
 * Bid pages (home, and a department's page) whose first section can be a full-bleed cover photograph the header sits over until
 * the page scrolls. The route only says one is possible: the cover itself registers when it is a
 * photograph, so a plate or a type-only cover keeps the header solid.
 */
export function bidRouteMayHaveHero(pathname: string): boolean {
  return pathname === "/" || pathname.startsWith("/departments/");
}

/**
 * The server renders the header solid, which reads on every page; it turns transparent once a
 * cover photograph has mounted, before the first paint of the transition.
 */
export const bidHeroPresence = createHeroPresence({ assumedOnServer: false });
