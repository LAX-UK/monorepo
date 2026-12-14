/** @vitest-environment jsdom */
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EnquiryUploadField } from "./enquiry-upload-field";

const done = {
  id: "1",
  name: "front.jpg",
  size: 2000,
  kind: "image",
  state: "done",
  progress: 1,
  previewUrl: "blob:x",
} as never;

describe("upload preview thumbnail", () => {
  it("falls back to the hatch when the preview cannot load", () => {
    const { container } = render(
      <EnquiryUploadField items={[done]} onFiles={vi.fn()} onRemove={vi.fn()} />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });
});
