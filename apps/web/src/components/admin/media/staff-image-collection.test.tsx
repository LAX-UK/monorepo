import type { UploadGalleryItem } from "@/lib/forms/image/use-upload-gallery";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  StaffImageCollection,
  type StaffImageEntry,
  freeSlots,
  imageCollectionHint,
} from "./staff-image-collection";

const gallery = vi.hoisted(() => ({
  items: [] as UploadGalleryItem[],
  uploadFiles: vi.fn(),
  retry: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("@/lib/forms/image/use-upload-gallery", () => ({
  useUploadGallery: () => gallery,
}));
vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));

const item = (
  status: UploadGalleryItem["status"],
  extra: Partial<UploadGalleryItem> = {},
): UploadGalleryItem => ({
  id: `item-${status}`,
  fileName: "bowl.jpg",
  status,
  file: new File(["x"], "bowl.jpg", { type: "image/jpeg" }),
  ...extra,
});

function setup(props: { maxFiles?: number; value?: StaffImageEntry[] } = {}) {
  return render(
    <StaffImageCollection
      kind="sale_cover"
      value={props.value ?? []}
      onChange={() => {}}
      noun="cover image"
      uploadLabel="Upload cover image"
      maxFiles={props.maxFiles ?? 1}
    />,
  );
}

const fileInput = () => screen.getByLabelText(/Upload cover image/) as HTMLInputElement;

describe("StaffImageCollection upload lock", () => {
  afterEach(cleanup);
  beforeEach(() => {
    gallery.items = [];
    gallery.uploadFiles.mockReset();
    gallery.retry.mockReset();
    gallery.dismiss.mockReset();
  });

  it("is open when nothing is uploading", () => {
    setup();
    expect(fileInput()).toBeEnabled();
  });

  it.each(["uploading", "validating"] as const)(
    "closes a one-image field while a file is %s",
    (status) => {
      gallery.items = [item(status)];
      setup({ maxFiles: 1 });
      expect(fileInput()).toBeDisabled();
      expect(screen.getByText("Uploading…")).toBeInTheDocument();
    },
  );

  it("opens a one-image field again once the file fails", () => {
    gallery.items = [item("error", { message: "Upload failed." })];
    setup({ maxFiles: 1 });
    expect(fileInput()).toBeEnabled();
    expect(screen.queryByText("Uploading…")).toBeNull();
  });

  it("stays open for several images while one file is in flight and places are free", () => {
    gallery.items = [item("uploading")];
    setup({ maxFiles: 3, value: [{ key: "a.jpg" }] });
    expect(fileInput()).toBeEnabled();
    expect(screen.getByText(/1 more can be added/)).toBeInTheDocument();
  });

  it("closes a multi-image field once in-flight files take the last places", () => {
    gallery.items = [item("uploading")];
    setup({ maxFiles: 2, value: [{ key: "a.jpg" }] });
    expect(fileInput()).toBeDisabled();
    expect(screen.getByText("Uploading…")).toBeInTheDocument();
  });

  it("does not offer Retry while the only place is taken by another upload", () => {
    gallery.items = [
      item("uploading", { id: "going" }),
      item("error", { id: "failed", message: "Upload failed." }),
    ];
    setup({ maxFiles: 1 });
    expect(screen.getByRole("button", { name: "Retry bowl.jpg" })).toBeDisabled();
  });

  it("offers Retry again when a place is free", () => {
    gallery.items = [item("error", { message: "Upload failed." })];
    setup({ maxFiles: 1 });
    const retry = screen.getByRole("button", { name: "Retry bowl.jpg" });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    expect(gallery.retry).toHaveBeenCalledWith("item-error");
  });
});

describe("freeSlots", () => {
  it("takes in-flight files off the places left", () => {
    expect(freeSlots(5, 0, 2)).toBe(3);
    expect(freeSlots(6, 1, 2)).toBe(3);
  });
  it("is zero when in-flight files take the last place", () => {
    expect(freeSlots(1, 0, 1)).toBe(0);
    expect(freeSlots(2, 1, 5)).toBe(0);
    expect(freeSlots(2, 3, 0)).toBe(0);
  });
});

describe("imageCollectionHint", () => {
  const base = { formats: "JPEG, PNG or WebP", sizeLimit: "10 MB" };
  it("offers the free count, not the field limit, while uploads run", () => {
    expect(imageCollectionHint({ ...base, maxFiles: 5, placed: 0, inFlight: 2 })).toBe(
      "JPEG, PNG or WebP, up to 10 MB each. Up to 3 files.",
    );
  });
  it("shows the uploading state when in-flight files take the last place", () => {
    expect(imageCollectionHint({ ...base, maxFiles: 1, placed: 0, inFlight: 1 })).toBe(
      "Uploading…",
    );
  });
  it("shows the full state when no places remain", () => {
    expect(imageCollectionHint({ ...base, maxFiles: 1, placed: 1, inFlight: 0 })).toBe(
      "Remove the image to upload another.",
    );
  });
  it("uses the singular when one place is free", () => {
    expect(imageCollectionHint({ ...base, maxFiles: 3, placed: 0, inFlight: 2 })).toBe(
      "JPEG, PNG or WebP, up to 10 MB each. Up to 1 file.",
    );
    expect(imageCollectionHint({ ...base, maxFiles: 2, placed: 0, inFlight: 1 })).toBe(
      "JPEG, PNG or WebP, up to 10 MB each. Up to 1 file.",
    );
  });
  it("counts the places left once some are placed", () => {
    expect(imageCollectionHint({ ...base, maxFiles: 5, placed: 2, inFlight: 0 })).toBe(
      "JPEG, PNG or WebP, up to 10 MB each. 3 more can be added.",
    );
  });
  it("states the limit when a multi-file field is full", () => {
    expect(imageCollectionHint({ ...base, maxFiles: 3, placed: 3, inFlight: 0 })).toBe(
      "3 is the most. Remove one to add another.",
    );
  });
});

describe("StaffImageCollection hint while uploads run", () => {
  afterEach(cleanup);
  it("shows 3 when 5 places are left and 2 files are in flight", () => {
    gallery.items = [item("uploading", { id: "a" }), item("validating", { id: "b" })];
    setup({ maxFiles: 5 });
    expect(screen.getByText(/Up to 3 files/)).toBeInTheDocument();
    expect(fileInput()).toBeEnabled();
  });
  it("shows the full state when 1 place is left and 1 file is in flight", () => {
    gallery.items = [item("uploading")];
    setup({ maxFiles: 2, value: [{ key: "a.jpg" }] });
    expect(screen.getByText("Uploading…")).toBeInTheDocument();
    expect(fileInput()).toBeDisabled();
  });
});
