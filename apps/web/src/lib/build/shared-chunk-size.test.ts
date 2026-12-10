import { describe, expect, it } from "vitest";
import { SHARED_CHUNK_MIN_SIZE, lowerSharedChunkSize } from "./shared-chunk-size";

describe("lowerSharedChunkSize", () => {
  it("sets the split threshold and keeps the rest of the chunk plan", () => {
    const cacheGroups = { framework: { name: "framework" } };
    const config = {
      optimization: { splitChunks: { minSize: 20_000, maxInitialRequests: 25, cacheGroups } },
    };

    lowerSharedChunkSize(config);

    expect(config.optimization.splitChunks).toEqual({
      minSize: SHARED_CHUNK_MIN_SIZE,
      maxInitialRequests: 25,
      cacheGroups,
    });
  });

  it("takes a threshold of the caller's choosing", () => {
    const config = { optimization: { splitChunks: { minSize: 20_000 } } };

    lowerSharedChunkSize(config, 4_000);

    expect(config.optimization.splitChunks.minSize).toBe(4_000);
  });

  it("leaves a build with no chunk plan alone", () => {
    const withFalse = { optimization: { splitChunks: false } };
    const withoutPlan = {};

    lowerSharedChunkSize(withFalse);
    lowerSharedChunkSize(withoutPlan);

    expect(withFalse).toEqual({ optimization: { splitChunks: false } });
    expect(withoutPlan).toEqual({});
  });
});
