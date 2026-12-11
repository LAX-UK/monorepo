import pino from "pino";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { IMediaAssetProcessorRepository } from "../interfaces/media-asset-processor.repository.js";
import { SharpImageProcessor } from "../lib/sharp-image-processor.js";
import type { UploadStorage } from "../lib/upload-storage.js";
import { processImageJob } from "./process-image.js";

const log = pino({ level: "silent" });

function repo() {
  const upsertProcessed = vi.fn(async () => undefined);
  const repository: IMediaAssetProcessorRepository = {
    upsertProcessed,
    listUnmeasuredExternalLotPictures: vi.fn(async () => []),
  };
  return { repository, upsertProcessed };
}

function storageHolding(bytes: Buffer | null): UploadStorage {
  return {
    headObject: async () =>
      bytes ? { contentType: "image/png", byteSize: bytes.length, etag: "e" } : null,
    getObjectBytes: async () => bytes,
  } as unknown as UploadStorage;
}

describe("processImageJob", () => {
  it("stores the size, the blur preview and the main colour of an uploaded picture", async () => {
    const bytes = await sharp({
      create: { width: 64, height: 48, channels: 3, background: "#c8321e" },
    })
      .png()
      .toBuffer();
    const { repository, upsertProcessed } = repo();

    await processImageJob({
      mediaAssetProcessorRepo: repository,
      storage: storageHolding(bytes),
      processor: new SharpImageProcessor(),
      key: "/uploads/work.png",
      log,
    });

    expect(upsertProcessed).toHaveBeenCalledWith({
      key: "uploads/work.png",
      width: 64,
      height: 48,
      blurDataURL: expect.stringMatching(/^data:image\/webp;base64,/),
      dominantHex: "#c8321e",
    });
  });

  it("stores nothing when the object is missing", async () => {
    const { repository, upsertProcessed } = repo();
    await processImageJob({
      mediaAssetProcessorRepo: repository,
      storage: storageHolding(null),
      processor: new SharpImageProcessor(),
      key: "uploads/gone.png",
      log,
    });
    expect(upsertProcessed).not.toHaveBeenCalled();
  });

  it("stores the picture without a colour when the colour cannot be read", async () => {
    const bytes = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#336699" },
    })
      .png()
      .toBuffer();
    const { repository, upsertProcessed } = repo();
    const processor = new SharpImageProcessor();
    vi.spyOn(processor, "dominantHex").mockResolvedValue(null);

    await processImageJob({
      mediaAssetProcessorRepo: repository,
      storage: storageHolding(bytes),
      processor,
      key: "uploads/work.png",
      log,
    });

    expect(upsertProcessed).toHaveBeenCalledWith(
      expect.objectContaining({ key: "uploads/work.png", width: 8, dominantHex: null }),
    );
  });
});
