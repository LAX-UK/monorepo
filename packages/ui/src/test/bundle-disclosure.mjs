// Prints the browser bundle of src/test/disclosure-entry.tsx (see disclosureBundle in motion-browser.ts).
import { fileURLToPath } from "node:url";
import { build } from "vite";

const entry = fileURLToPath(new URL("./disclosure-entry.tsx", import.meta.url));
const result = await build({
  configFile: false,
  logLevel: "silent",
  define: { "process.env.NODE_ENV": '"production"' },
  mode: "production",
  esbuild: { jsx: "automatic", jsxDev: false },
  build: {
    write: false,
    minify: false,
    lib: { entry, formats: ["iife"], name: "LaxDisclosure", fileName: "disclosure" },
  },
});
const outputs = Array.isArray(result) ? result : [result];
const chunk = outputs[0].output.find((o) => o.type === "chunk");
if (!chunk) throw new Error("disclosure bundle produced no code");
process.stdout.write(chunk.code);
