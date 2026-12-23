import { createRequire } from "node:module";
import path from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const ROOT = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(ROOT, "apps/web/package.json"));
const { build } = await import(require.resolve("vite", { paths: [path.join(ROOT, "packages/ui")] }));
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const uiSrc = path.join(ROOT, "packages/ui/src");
const mkSrc = path.join(ROOT, "packages/marketing-ui/src");
const result = await build({
  configFile: false,
  logLevel: "warn",
  root: ROOT,
  define: { "process.env.NODE_ENV": '"production"' },
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: [
      { find: /^@auction\/ui\/components\/(.+)$/, replacement: `${uiSrc}/components/ui/$1.tsx` },
      { find: /^@auction\/ui$/, replacement: `${uiSrc}/index.ts` },
      { find: /^@auction\/ui\/(.+)$/, replacement: `${uiSrc}/$1` },
      { find: /^@auction\/marketing-ui\/(.+)$/, replacement: `${mkSrc}/$1` },
    ],
  },
  build: {
    write: false,
    minify: false,
    lib: { entry: path.join(ROOT, ".shots-harness/entry.tsx"), formats: ["iife"], name: "H", fileName: "h" },
  },
});
const chunk = (Array.isArray(result) ? result[0] : result).output.find((o) => o.type === "chunk");
writeFileSync(path.join(out, "h.js"), chunk.code);
console.log("bundle", chunk.code.length);
