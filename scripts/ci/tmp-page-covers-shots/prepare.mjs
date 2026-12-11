#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
// Temporary: gives the screenshot run real pictures to choose. Not for merge.
// Makes two cover pictures from a picture already in apps/web/public, and lets next/image load
// them from this machine, so a stored key resolves to a picture the page can show.
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(path.resolve("apps/web/package.json"));
const sharp = require("sharp");

const source = "apps/web/public/demo/flow-field-no-7.jpg";
const out = (name) => `apps/web/public/demo/${name}`;

await sharp(source)
  .resize(2400, 2400)
  .extract({ left: 0, top: 600, width: 2400, height: 1200 })
  .jpeg({ quality: 82 })
  .toFile(out("page-cover-wide.jpg"));
await sharp(source)
  .resize(1200, 1200)
  .extract({ left: 0, top: 300, width: 1200, height: 600 })
  .jpeg({ quality: 82 })
  .toFile(out("page-cover-narrow.jpg"));
await sharp(source).resize(1500, 1500).jpeg({ quality: 82 }).toFile(out("page-cover-object.jpg"));

const configPath = "apps/web/next.config.ts";
const config = readFileSync(configPath, "utf8");
if (!config.includes("images: {")) throw new Error("next.config.ts has no images block");
writeFileSync(configPath, config.replace("images: {", "images: {\n    unoptimized: true,"));
console.log("pictures made; next/image set to load them as they are");
