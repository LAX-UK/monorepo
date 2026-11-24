/** @vitest-environment jsdom */
import type { UploadItem } from "@/lib/private-sales/enquiry-uploads";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EnquiryUploadField } from "./enquiry-upload-field";

function item(change: Partial<UploadItem>): UploadItem {
  return {
    id: "1",
    name: "front.jpg",
    size: 2_000_000,
    kind: "image",
    state: "uploading",
    progress: 0.42,
    ...change,
  };
}

function renderField(items: UploadItem[]) {
  return render(<EnquiryUploadField items={items} onFiles={vi.fn()} onRemove={vi.fn()} />);
}

const bar = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-progress-bar]");

describe("EnquiryUploadField upload bar (TCM-22)", () => {
  it("is the kit bar: the same 96px rounded track, its fill sliding with transform, not width", () => {
    const track = bar(renderField([item({})]).container) as HTMLElement;
    expect(track).toHaveClass("mt-1", "h-1", "w-24", "rounded-full", "bg-lax-line");
    const fill = track.firstElementChild as HTMLElement;
    expect(fill).toHaveClass("rounded-full", "bg-lax-ink", "transition-transform");
    expect(fill).toHaveClass("motion-reduce:transition-none");
    expect(fill.className).not.toMatch(/transition-\[width\]/);
    expect(fill.style.width).toBe("");
    expect(fill.style.transform).toBe(
      "translateX(calc(max(42%, var(--lax-progress-min, 0px)) - 100%))",
    );
  });

  it("still shows a 6% sliver as soon as an upload starts", () => {
    const fill = bar(renderField([item({ progress: 0 })]).container)
      ?.firstElementChild as HTMLElement;
    expect(fill.style.transform).toBe(
      "translateX(calc(max(6%, var(--lax-progress-min, 0px)) - 100%))",
    );
  });

  it("says the progress in words and keeps the bar out of the accessibility tree", () => {
    const { container } = renderField([item({})]);
    expect(screen.getByText("Uploading front.jpg, 42%")).toHaveClass("sr-only");
    expect(bar(container)).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("draws no bar once the file is in or was turned away", () => {
    const { container } = renderField([
      item({ id: "a", state: "done", progress: 1 }),
      item({ id: "b", state: "rejected", reason: "This file is too large." }),
    ]);
    expect(bar(container)).toBeNull();
    expect(screen.getByText("This file is too large.")).toBeInTheDocument();
  });
});
