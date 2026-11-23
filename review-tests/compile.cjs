// usage: node compile.cjs <repoRoot> <outDir>
const path = require("node:path");
const fs = require("node:fs");
const root = process.argv[2];
const out = process.argv[3];
const req = (m) => require(require.resolve(m, { paths: [root] }));
const postcss = req("postcss");
const tw = req("@tailwindcss/postcss");
const apps = {
  web: ["globals.css"],
  account: ["globals.css"],
  art: ["base.css", "footer.css"],
  shop: [
    "account.css",
    "orders.css",
    "commerce.css",
    "base.css",
    "catalogue.css",
    "edition-card.css",
    "footer.css",
    "header.css",
    "home.css",
    "product.css",
    "release-alerts.css",
    "edition-page.css",
    "state.css",
    "elements.css",
  ],
};
(async () => {
  for (const [app, files] of Object.entries(apps)) {
    const appDir = path.join(root, "apps", app);
    let css = "";
    for (const f of files) {
      const from = path.join(appDir, "src/app", f);
      const r = await postcss([tw({ base: appDir })]).process(fs.readFileSync(from, "utf8"), {
        from,
      });
      css += `/* ${f} */\n${r.css}\n`;
    }
    fs.writeFileSync(path.join(out, `${app}.css`), css);
    console.log(app, css.length);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
