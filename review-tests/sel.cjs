// usage: node sel.cjs <dir> app...  - lists every declaration of the logo-relevant tokens with its selector context
const fs = require("node:fs");
const path = require("node:path");
const postcss = require(
  require.resolve("postcss", {
    paths: ["/home/user/monorepo/.claude/worktrees/agent-a75ed0d6487a34ee3"],
  }),
);
const [dir, ...apps] = process.argv.slice(2);
for (const a of apps) {
  const root = postcss.parse(fs.readFileSync(path.join(dir, `${a}.css`), "utf8"));
  root.walkDecls((d) => {
    if (
      /^--(color-on-surface|brand-light-cream|color-brand-light-cream|color-brand-900|color-hero-foreground)$/.test(
        d.prop,
      )
    ) {
      let p = d.parent;
      const ctx = [];
      while (p && p.type !== "root") {
        ctx.unshift(p.type === "rule" ? p.selector : `@${p.name} ${p.params}`);
        p = p.parent;
      }
      console.log(a, "|", ctx.join(" > ").replace(/\s+/g, " "), "|", d.prop, ":", d.value);
    }
  });
}
