// Prints the browser bundle of src/test/notice-entry.tsx (see noticeBundle in motion-browser.ts).
import { fileURLToPath } from "node:url";
import { build } from "vite";

const entry = fileURLToPath(new URL("./notice-entry.tsx", import.meta.url));
const result = await build({
  configFile: false,
  logLevel: "silent",
  define: { "process.env.NODE_ENV": '"production"' },
  mode: "production",
  esbuild: { jsx: "automatic", jsxDev: false },
  build: {
    write: false,
    minify: false,
    lib: { entry, formats: ["iife"], name: "LaxNotices", fileName: "notices" },
  },
});
const outputs = Array.isArray(result) ? result : [result];
const chunk = outputs[0].output.find((o) => o.type === "chunk");
if (!chunk) throw new Error("notices bundle produced no code");
process.stdout.write(chunk.code);
