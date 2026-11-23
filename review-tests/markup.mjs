import { writeFileSync } from "node:fs";
// Renders the real LaxLogo / LaxLockup markup each app uses, to a JSON file.
import { createRequire } from "node:module";
const R = "/home/user/monorepo/.claude/worktrees/agent-a75ed0d6487a34ee3";
const require = createRequire(`${R}/apps/art/package.json`);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { LaxLogo } = await import(`${R}/packages/marketing-ui/dist/lax-logo.js`);
const { LaxLockup } = await import(`${R}/packages/marketing-ui/dist/lax-lockup.js`);
const h = React.createElement;
const out = {
  artHeader: renderToStaticMarkup(h(LaxLogo, { className: "art-header__logo" })),
  artMark: renderToStaticMarkup(h(LaxLogo, { kind: "mark", className: "art-header__logo" })),
  artFooter: renderToStaticMarkup(h(LaxLogo, { className: "art-footer__logo" })),
  shopCompact: renderToStaticMarkup(
    h(LaxLogo, { kind: "shop", className: "shop-header__logo shop-header__logo--compact" }),
  ),
  shopFull: renderToStaticMarkup(
    h(LaxLogo, { kind: "shop-exchange", className: "shop-header__logo shop-header__logo--full" }),
  ),
  shopFooter: renderToStaticMarkup(
    h(LaxLogo, { kind: "shop-exchange", className: "shop-footer__logo" }),
  ),
  bidLockup: renderToStaticMarkup(h(LaxLockup, { kind: "bid", className: "block h-10 w-auto" })),
  accountLockup: renderToStaticMarkup(
    h(LaxLockup, { kind: "account", className: "block h-10 w-auto" }),
  ),
  exchangeLogo: renderToStaticMarkup(h(LaxLogo, {})),
};
writeFileSync(new URL("./markup.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
