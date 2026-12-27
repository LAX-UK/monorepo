import { describe, expect, it } from "vitest";
import { checkFiles, fileMatchesAccept, formatFileLimit } from "./file-dropzone-limits.js";

const file = (name: string, type: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type });

describe("fileMatchesAccept", () => {
  it("accepts everything for an empty or missing list", () => {
    expect(fileMatchesAccept(file("a.bin", ""), undefined)).toBe(true);
    expect(fileMatchesAccept(file("a.bin", ""), " , ")).toBe(true);
  });

  it("matches extensions, wildcard types and exact types, ignoring case", () => {
    expect(fileMatchesAccept(file("Photo.JPG", "image/jpeg"), ".jpg")).toBe(true);
    expect(fileMatchesAccept(file("a.png", "image/png"), "image/*")).toBe(true);
    expect(fileMatchesAccept(file("a.pdf", "application/pdf"), "Application/PDF")).toBe(true);
    expect(fileMatchesAccept(file("a.pdf", "application/pdf"), "image/*,.png")).toBe(false);
  });
});

describe("formatFileLimit", () => {
  it("says megabytes from 1 MB and kilobytes below, never under 1 KB", () => {
    expect(formatFileLimit(10 * 1024 * 1024)).toBe("10 MB");
    expect(formatFileLimit(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(formatFileLimit(512 * 1024)).toBe("512 KB");
    expect(formatFileLimit(10)).toBe("1 KB");
  });
});

describe("checkFiles", () => {
  it("sorts files into accepted and rejected with the reason", () => {
    const ok = file("a.png", "image/png", 100);
    const wrongType = file("b.pdf", "application/pdf", 100);
    const big = file("c.png", "image/png", 5000);
    const extra = file("d.png", "image/png", 100);
    const result = checkFiles([ok, wrongType, big, extra], {
      accept: "image/*",
      maxSize: 1000,
      maxFiles: 1,
    });
    expect(result.accepted).toEqual([ok]);
    expect(result.rejected).toEqual([
      { file: wrongType, reason: "type" },
      { file: big, reason: "size" },
      { file: extra, reason: "count" },
    ]);
  });

  it("accepts all files when no limits are set", () => {
    const files = [file("a", ""), file("b", "")];
    expect(checkFiles(files, {})).toEqual({ accepted: files, rejected: [] });
  });
});
