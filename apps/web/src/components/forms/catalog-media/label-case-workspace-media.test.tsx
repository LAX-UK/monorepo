import { PressMentionTypePlaceholder } from "@/components/illustrations/press-type-placeholders";
import { capsStyleInSource, elementsWithCapsStyle } from "@/test/label-case";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CatalogMediaCard } from "./catalog-media-card";
import { CatalogMediaDropzone } from "./catalog-media-dropzone";

/** Bid workspace and catalogue media labels (TCM-14). */
const WORKSPACE_MEDIA_SOURCES = [
  "components/admin/catalog/catalog-list-mobile-summary.tsx",
  "components/dashboard/submission-lot-ready-checklist.tsx",
  "components/forms/sortable-image-card.tsx",
  "components/forms/catalog-media/catalog-media-dropzone.tsx",
  "components/forms/catalog-media/catalog-media-card.tsx",
  "components/illustrations/press-type-placeholders.tsx",
];

describe("Bid workspace and catalogue media labels are sentence case (TCM-14)", () => {
  it("no workspace or media source sets capitals or caps tracking", () => {
    expect(WORKSPACE_MEDIA_SOURCES.flatMap(capsStyleInSource)).toEqual([]);
  });

  it("the dropzone title stays the label of its file input, as written", () => {
    const { container } = render(
      <CatalogMediaDropzone
        inputId="photos"
        title="Add submission images"
        description="JPEG or PNG."
        accept="image/*"
        onFilesSelected={vi.fn()}
      />,
    );
    expect(screen.getByText("Add submission images")).toBeVisible();
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });

  it("the media card's order and primary badges read as written", () => {
    const { container } = render(
      <ul>
        <CatalogMediaCard title="Front" orderLabel="Image 1" primaryLabel="Primary" />
      </ul>,
    );
    expect(screen.getByText("Image 1")).toBeVisible();
    expect(screen.getByText("Primary")).toBeVisible();
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });

  it("the press placeholder label reads as written", () => {
    const { container } = render(
      <PressMentionTypePlaceholder mentionType="feature" label="Feature" />,
    );
    expect(screen.getByText("Feature")).toBeInTheDocument();
    expect(elementsWithCapsStyle(container)).toEqual([]);
  });
});
