import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { checkFiles, fileMatchesAccept, formatFileLimit } from "./file-dropzone-limits.js";
import { FileDropzone } from "./file-dropzone.js";

const pdf = new File(["x"], "a.pdf", { type: "application/pdf" });
const png = new File(["x"], "b.png", { type: "image/png" });
const big = new File([new Uint8Array(2048)], "big.pdf", { type: "application/pdf" });

function drop(zone: Element, files: File[]) {
  fireEvent.drop(zone, { dataTransfer: { files, types: ["Files"] } });
}

describe("fileMatchesAccept", () => {
  it("matches types, wildcards and extensions, and accepts all when empty", () => {
    expect(fileMatchesAccept(pdf, "application/pdf")).toBe(true);
    expect(fileMatchesAccept(png, "image/*")).toBe(true);
    expect(fileMatchesAccept(png, ".PNG,.jpg")).toBe(true);
    expect(fileMatchesAccept(png, "application/pdf")).toBe(false);
    expect(fileMatchesAccept(png, undefined)).toBe(true);
  });
});

describe("checkFiles", () => {
  it("sorts by type, size and count", () => {
    const { accepted, rejected } = checkFiles([pdf, png, big, pdf], {
      accept: "application/pdf",
      maxSize: 1024,
      maxFiles: 1,
    });
    expect(accepted).toEqual([pdf]);
    expect(rejected.map((r) => r.reason)).toEqual(["type", "size", "count"]);
  });
});

describe("formatFileLimit", () => {
  it("writes bytes in words", () => {
    expect(formatFileLimit(10 * 1024 * 1024)).toBe("10 MB");
    expect(formatFileLimit(512 * 1024)).toBe("512 KB");
  });
});

describe("FileDropzone", () => {
  it("starts idle with the button as its one control", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} hint="PDF, up to 10 MB" />);
    expect(container.firstElementChild).toHaveAttribute("data-state", "idle");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Choose files" })).toHaveAccessibleDescription(
      "PDF, up to 10 MB",
    );
  });

  it("passes accept and multiple to the hidden input", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} accept="image/png" multiple />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toHaveAttribute("accept", "image/png");
    expect(input.multiple).toBe(true);
  });

  it("shows drag-over while files are over it and clears on leave", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} />);
    const zone = container.firstElementChild as HTMLElement;
    fireEvent.dragEnter(zone, { dataTransfer: { types: ["Files"] } });
    expect(zone).toHaveAttribute("data-state", "drag-over");
    fireEvent.dragLeave(zone, { relatedTarget: null });
    expect(zone).toHaveAttribute("data-state", "idle");
  });

  it("ignores drags that carry no files", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} />);
    const zone = container.firstElementChild as HTMLElement;
    fireEvent.dragEnter(zone, { dataTransfer: { types: ["text/plain"] } });
    expect(zone).toHaveAttribute("data-state", "idle");
  });

  it("hands over dropped files that pass and reports the rest", () => {
    const onFiles = vi.fn();
    const onReject = vi.fn();
    const { container } = render(
      <FileDropzone
        onFiles={onFiles}
        onReject={onReject}
        accept="application/pdf"
        multiple
        maxSize={1024}
      />,
    );
    const zone = container.firstElementChild as HTMLElement;
    drop(zone, [pdf, png, big]);
    expect(onFiles).toHaveBeenCalledWith([pdf]);
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(zone).toHaveAttribute("data-state", "error");
    expect(screen.getByText(/b\.png is not a file type we accept and 1 more/)).toBeInTheDocument();
  });

  it("names a file over the size limit", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} maxSize={1024} />);
    drop(container.firstElementChild as Element, [big]);
    expect(screen.getByText("big.pdf is over 1 KB")).toBeInTheDocument();
  });

  it("takes one file when not multiple", () => {
    const onFiles = vi.fn();
    const { container } = render(<FileDropzone onFiles={onFiles} />);
    drop(container.firstElementChild as Element, [pdf, png]);
    expect(onFiles).toHaveBeenCalledWith([pdf]);
    expect(screen.getByText("Add up to 1 file at a time")).toBeInTheDocument();
  });

  it("applies the same limits to the button's chooser", () => {
    const onFiles = vi.fn();
    const { container } = render(<FileDropzone onFiles={onFiles} accept="application/pdf" />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    act(() => {
      fireEvent.change(input, { target: { files: [png] } });
    });
    expect(onFiles).not.toHaveBeenCalled();
    expect(screen.getByText(/not a file type/)).toBeInTheDocument();
  });

  it("shows the caller's error over a rejection", () => {
    const { container } = render(
      <FileDropzone onFiles={vi.fn()} error="Upload failed. Try again." />,
    );
    expect(container.firstElementChild).toHaveAttribute("data-state", "error");
    expect(screen.getByText("Upload failed. Try again.")).toBeInTheDocument();
  });

  it("takes no drops and opens no chooser when disabled", () => {
    const onFiles = vi.fn();
    const { container } = render(
      <FileDropzone onFiles={onFiles} disabledReason="Sale is closed" />,
    );
    const zone = container.firstElementChild as HTMLElement;
    expect(zone).toHaveAttribute("data-state", "disabled");
    fireEvent.dragEnter(zone, { dataTransfer: { types: ["Files"] } });
    expect(zone).toHaveAttribute("data-state", "disabled");
    drop(zone, [pdf]);
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("keeps its live region mounted and out of display:none while empty", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} maxSize={1024} />);
    const region = container.querySelector("[aria-live]") as HTMLElement;
    expect(region).toBeInTheDocument();
    expect(region).toHaveClass("sr-only");
    expect(region.className).not.toMatch(/empty:hidden|\bhidden\b/);
    drop(container.firstElementChild as Element, [big]);
    expect(container.querySelector("[aria-live]")).toBe(region);
    expect(region).not.toHaveClass("sr-only");
    expect(region).toHaveTextContent("big.pdf is over 1 KB");
  });

  it("announces a repeated identical rejection again", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} maxSize={1024} />);
    const zone = container.firstElementChild as Element;
    drop(zone, [big]);
    const first = screen.getByText("big.pdf is over 1 KB");
    drop(zone, [big]);
    const second = screen.getByText("big.pdf is over 1 KB");
    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
  });

  it("does not let an empty error hide a real rejection", () => {
    const { container } = render(<FileDropzone onFiles={vi.fn()} maxSize={1024} error="" />);
    drop(container.firstElementChild as Element, [big]);
    expect(container.firstElementChild).toHaveAttribute("data-state", "error");
    expect(screen.getByText("big.pdf is over 1 KB")).toBeInTheDocument();
  });
});
