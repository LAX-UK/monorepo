// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// An upload that has reported 42% and is still running.
vi.mock("@/lib/shop-media-upload.client", () => ({
  uploadShopMediaFile: ({
    onProgress,
  }: { onProgress: (loaded: number, total: number) => void }) => {
    onProgress(42, 100);
    return new Promise(() => {});
  },
}));

const { ArtworkMediaField } = await import("./artwork-media-field.client");

async function startUpload() {
  const { container } = render(
    <ArtworkMediaField images={[]} onChange={vi.fn()} importedImageUrl={null} id="media" />,
  );
  const input = container.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
  const file = new File(["x"], "sunset.jpg", { type: "image/jpeg" });
  await act(async () => {
    fireEvent.change(input, { target: { files: [file] } });
  });
  return container;
}

describe("ArtworkMediaField upload bar (TCM-22)", () => {
  it("is the staff ProgressBar: same thin track, its fill sliding with transform, not width", async () => {
    const container = await startUpload();
    expect(screen.getByText("42%")).toBeInTheDocument();
    const track = container.querySelector<HTMLElement>("[data-progress-bar]") as HTMLElement;
    expect(track).toHaveClass("mt-1.5", "h-1", "rounded-full", "bg-staff-sunken");
    const fill = track.firstElementChild as HTMLElement;
    expect(fill).toHaveClass("rounded-full", "bg-staff-ink", "transition-transform");
    expect(fill).toHaveClass("motion-reduce:transition-none");
    expect(fill.className).not.toMatch(/transition-\[width\]|duration-\d/);
    expect(fill.style.width).toBe("");
    expect(fill.style.transform).toBe(
      "translateX(calc(max(42%, var(--lax-progress-min, 0px)) - 100%))",
    );
  });

  it("leaves the readable value to the percentage beside it: the bar is hidden from assistive tech", async () => {
    const container = await startUpload();
    expect(container.querySelector("[data-progress-bar]")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
