import type { UploadGalleryItem } from "@/lib/forms/image/use-upload-gallery";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StaffImageCollection, type StaffImageEntry } from "./staff-image-collection";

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
