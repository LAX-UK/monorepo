// @vitest-environment jsdom
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApplicationUpload } from "./use-application-uploads.client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const uploads = vi.hoisted(() => ({ list: [] as ApplicationUpload[] }));

vi.mock("./use-application-uploads.client", () => ({
  useApplicationUploads: () => ({
    uploads: uploads.list,
    busy: uploads.list.some((upload) => upload.error === null),
    add: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

const { ApplicationWorkStep } = await import("./application-work-step.client");

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function renderWith(list: ApplicationUpload[]) {
  uploads.list = list;
  await act(async () => {
    root.render(
      <ApplicationWorkStep
        applicationId="app-1"
        works={[]}
        errors={{}}
        onWorkChange={vi.fn()}
        onRemove={vi.fn()}
        onUploaded={vi.fn()}
      />,
    );
  });
}

const bars = () => Array.from(host.querySelectorAll<HTMLElement>("[data-progress-bar]"));

describe("ApplicationWorkStep upload bar (TCM-22)", () => {
  it("is the kit bar: the same square 4px track, its fill sliding with transform, not width", async () => {
    await renderWith([{ id: "1", name: "river.jpg", progress: 0.37, error: null }]);
    const [track] = bars();
    expect(track?.className).toContain("h-1");
    expect(track?.className).toContain("w-full");
    expect(track?.className).toContain("rounded-none");
    expect(track?.className).toContain("bg-surface-container-high");
    const fill = track?.firstElementChild as HTMLElement;
    expect(fill.className).toContain("rounded-none");
    expect(fill.className).toContain("bg-on-surface");
    expect(fill.className).toContain("transition-transform");
    expect(fill.className).not.toMatch(/transition-\[width\]/);
    expect(fill.style.width).toBe("");
    expect(fill.style.transform).toBe(
      "translateX(calc(max(37%, var(--lax-progress-min, 0px)) - 100%))",
    );
  });

  it("does not move under reduced motion", async () => {
    await renderWith([{ id: "1", name: "river.jpg", progress: 0.37, error: null }]);
    expect(bars()[0]?.firstElementChild?.className).toContain("motion-reduce:transition-none");
  });

  it("is full while a file that has arrived is checked, and drawn for no failed file", async () => {
    await renderWith([
      { id: "1", name: "river.jpg", progress: null, error: null },
      { id: "2", name: "big.tiff", progress: 0.5, error: "big.tiff is not a JPEG, PNG or WebP." },
    ]);
    expect(bars()).toHaveLength(1);
    expect((bars()[0]?.firstElementChild as HTMLElement).style.transform).toBe("translateX(0%)");
  });

  it("keeps the file's name in words and the bar out of the accessibility tree", async () => {
    await renderWith([{ id: "1", name: "river.jpg", progress: 0.37, error: null }]);
    expect(host.querySelector('[aria-label="Uploads"]')?.textContent).toContain("river.jpg");
    expect(bars()[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelector('[role="progressbar"]')).toBeNull();
  });
});
