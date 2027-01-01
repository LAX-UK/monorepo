import sharp from "sharp";
import { storageKeyOf } from "../../lib/media-key.js";
import { type AtgImageInspector, atgImageProblem } from "./atg-image-inspector.js";

/** The address ATG should download an image from, or why it can't have it. */
export type AtgPreparedImage = { url: string } | { problem: string };

/** Port for readying a lot image for ATG. */
export interface AtgImagePreparer {
  prepare(url: string): Promise<AtgPreparedImage>;
}

export type AtgImageStorage = {
  headObject(key: string): Promise<unknown | null>;
  getObjectBytes(key: string, maxBytes: number): Promise<Buffer | null>;
  putObject(key: string, body: Buffer, contentType: string): Promise<unknown>;
};

const CONVERTIBLE_TYPES = new Set(["image/png", "image/webp"]);
const JPEG_QUALITY = 88;
/** A stored original larger than this is not read for conversion. */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

/** Where the JPG copy of a stored picture lives: beside the original, so it is made once. */
export function atgJpegKey(sourceKey: string): string {
  return `${sourceKey}.atg.jpg`;
}

/** A full-size sRGB JPEG, turned the right way up, with any transparency on white. */
export async function renderAtgJpeg(bytes: Buffer): Promise<Buffer> {
  return sharp(bytes)
    .rotate()
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}

/**
 * ATG downloads images by address and takes only JPG. A JPG goes as it is; a stored PNG or WebP
 * gets a JPG copy in the media bucket and ATG is given that. The original is never changed.
 */
export class ConvertingAtgImagePreparer implements AtgImagePreparer {
  constructor(
    private readonly deps: {
      inspector: AtgImageInspector;
      storage: AtgImageStorage;
      /** Where stored pictures are served from. */
      mediaBaseUrl: string;
      onError?: (url: string, err: unknown) => void;
    },
  ) {}

  async prepare(url: string): Promise<AtgPreparedImage> {
    const facts = await this.deps.inspector.inspect(url);
    const type = facts.error ? null : facts.contentType;
    if (type && CONVERTIBLE_TYPES.has(type)) return this.convert(url);
    if (type && type !== "image/jpeg") {
      return { problem: `must be a JPG, PNG or WebP (is ${type})` };
    }
    const problem = atgImageProblem(facts);
    return problem ? { problem } : { url };
  }

  private async convert(url: string): Promise<AtgPreparedImage> {
    const base = this.deps.mediaBaseUrl.replace(/\/+$/, "");
    const encodedKey = storageKeyOf(url, base);
    if (!encodedKey) {
      return { problem: "is hosted elsewhere and can't be converted; upload it to the lot" };
    }
    try {
      const sourceKey = decodeURIComponent(encodedKey);
      const copyKey = atgJpegKey(sourceKey);
      if (!(await this.deps.storage.headObject(copyKey))) {
        const original = await this.deps.storage.getObjectBytes(sourceKey, MAX_SOURCE_BYTES + 1);
        if (!original) return { problem: "couldn't be converted to JPG (the file is missing)" };
        if (original.byteLength > MAX_SOURCE_BYTES) {
          return { problem: "is too large to convert to JPG (over 25 MB)" };
        }
        let jpeg: Buffer;
        try {
          jpeg = await renderAtgJpeg(original);
        } catch (err) {
          this.deps.onError?.(url, err);
          return { problem: "couldn't be converted to JPG (the file may be damaged)" };
        }
        await this.deps.storage.putObject(copyKey, jpeg, "image/jpeg");
      }
      const copyUrl = `${base}/${copyKey.split("/").map(encodeURIComponent).join("/")}`;
      const problem = atgImageProblem(await this.deps.inspector.inspect(copyUrl));
      return problem ? { problem: `as a JPG copy ${problem}` } : { url: copyUrl };
    } catch (err) {
      this.deps.onError?.(url, err);
      return { problem: "couldn't be converted to JPG; try again" };
    }
  }
}
