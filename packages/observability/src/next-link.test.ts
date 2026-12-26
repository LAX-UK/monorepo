import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { keepNextLinkPassable } from "./next-link.js";

describe("keepNextLinkPassable", () => {
  it("maps next/link to the client module for server components on the server build", () => {
    const config: { module?: { rules?: unknown[] } } = { module: { rules: [] } };
    keepNextLinkPassable(config, { isServer: true });
    expect(config.module?.rules).toEqual([
      {
        issuerLayer: "rsc",
        resolve: {
          alias: {
            [createRequire(import.meta.url).resolve("next/link")]: "next/dist/client/app-dir/link",
          },
        },
      },
    ]);
  });

  it("leaves the client build alone", () => {
    const config: { module?: { rules?: unknown[] } } = {};
    keepNextLinkPassable(config, { isServer: false });
    expect(config.module).toBeUndefined();
  });
});
