import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AtgImageFacts } from "./atg-image-inspector.js";
import { ConvertingAtgImagePreparer } from "./atg-image-preparer.js";
import { gapImageName } from "./atg-mappers.js";

const BASE = "https://media.example";

function transparentPng(): Promise<Buffer> {
  return sharp({
    create: { width: 40, height: 30, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer();
}

/** The bucket and the public origin that serves it. */
function media() {
  const objects = new Map<string, { bytes: Buffer; type: string }>();
  const storage = {
    headObject: vi.fn(async (key: string) => objects.get(key) ?? null),
    getObjectBytes: vi.fn(
      async (key: string, max: number) => objects.get(key)?.bytes.subarray(0, max) ?? null,
    ),
    putObject: vi.fn(async (key: string, bytes: Buffer, type: string) => {
      objects.set(key, { bytes, type });
    }),
  };
  const inspector = {
    inspect: async (url: string): Promise<AtgImageFacts> => {
      const object = objects.get(decodeURIComponent(url.slice(BASE.length + 1)));
      if (!object) return { contentType: null, bytes: null, error: "HTTP 404" };
      return { contentType: object.type, bytes: object.bytes.byteLength, error: null };
    },
  };
  return { objects, storage, inspector };
}

describe("ConvertingAtgImagePreparer", () => {
  let bucket: ReturnType<typeof media>;
  let preparer: ConvertingAtgImagePreparer;

  beforeEach(() => {
    bucket = media();
    preparer = new ConvertingAtgImagePreparer({
      inspector: bucket.inspector,
      storage: bucket.storage,
      mediaBaseUrl: `${BASE}/`,
    });
  });

  it("gives ATG a JPG copy of a transparent PNG, flattened on white, under a .jpg name", async () => {
    const png = await transparentPng();
    bucket.objects.set("lots/a b.png", { bytes: png, type: "image/png" });

    const prepared = await preparer.prepare(`${BASE}/lots/a%20b.png`);

    expect(prepared).toEqual({ url: `${BASE}/lots/a%20b.png.atg.jpg` });
    const copy = bucket.objects.get("lots/a b.png.atg.jpg");
    expect(copy?.type).toBe("image/jpeg");
    const { data, info } = await sharp(copy?.bytes).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([40, 30, 3]);
    expect([...data.subarray(0, 3)]).toEqual([255, 255, 255]);
    expect(bucket.objects.get("lots/a b.png")?.bytes).toBe(png);
    expect(gapImageName(0)).toBe("1.jpg");
  });

  it("converts WebP too, and makes each copy only once", async () => {
    const webp = await sharp(await transparentPng())
      .webp()
      .toBuffer();
    bucket.objects.set("a.webp", { bytes: webp, type: "image/webp" });

    await preparer.prepare(`${BASE}/a.webp`);
    const again = await preparer.prepare(`${BASE}/a.webp`);

    expect(again).toEqual({ url: `${BASE}/a.webp.atg.jpg` });
    expect(bucket.storage.putObject).toHaveBeenCalledTimes(1);
  });

  it("sends a JPG as stored without reading it", async () => {
    bucket.objects.set("a.jpg", { bytes: Buffer.from("jpg"), type: "image/jpeg" });

    expect(await preparer.prepare(`${BASE}/a.jpg`)).toEqual({ url: `${BASE}/a.jpg` });
    expect(bucket.storage.getObjectBytes).not.toHaveBeenCalled();
    expect(bucket.storage.putObject).not.toHaveBeenCalled();
  });

  it("rejects a damaged file and stores nothing", async () => {
    bucket.objects.set("a.png", { bytes: Buffer.from("not a picture"), type: "image/png" });

    expect(await preparer.prepare(`${BASE}/a.png`)).toEqual({
      problem: "couldn't be converted to JPG (the file may be damaged)",
    });
    expect(bucket.storage.putObject).not.toHaveBeenCalled();
  });

  it("rejects other formats and pictures it can't read or convert", async () => {
    bucket.objects.set("a.gif", { bytes: Buffer.from("gif"), type: "image/gif" });
    const elsewhere = new ConvertingAtgImagePreparer({
      inspector: {
        inspect: async () => ({ contentType: "image/png", bytes: 10, error: null }),
      },
      storage: bucket.storage,
      mediaBaseUrl: BASE,
    });

    expect(await preparer.prepare(`${BASE}/a.gif`)).toEqual({
      problem: "must be a JPG, PNG or WebP (is image/gif)",
    });
    expect(await preparer.prepare(`${BASE}/gone.png`)).toEqual({
      problem: "couldn't be checked (HTTP 404)",
    });
    expect(await elsewhere.prepare("https://other.example/a.png")).toEqual({
      problem: "is hosted elsewhere and can't be converted; upload it to the lot",
    });
  });

  it("reports a storage failure instead of throwing", async () => {
    bucket.objects.set("a.png", { bytes: await transparentPng(), type: "image/png" });
    bucket.storage.putObject.mockRejectedValueOnce(new Error("unavailable"));

    expect(await preparer.prepare(`${BASE}/a.png`)).toEqual({
      problem: "couldn't be converted to JPG; try again",
    });
  });
});
