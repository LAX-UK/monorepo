import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ArtworkViewerLazy } from "./artwork-viewer-lazy.js";
import type { ArtworkViewerProps } from "./artwork-viewer.js";
import { preloadArtworkViewer } from "./preload.js";
import { whenViewerMounted } from "./viewer-presence.js";

const requested = vi.hoisted(() => vi.fn());

// The factory runs when the viewer's module is first requested, which is what is being counted.
vi.mock("./artwork-viewer.js", () => {
  requested();
  return { ArtworkViewer: () => <div data-testid="viewer" /> };
});

const PROPS: ArtworkViewerProps = {
  open: false,
  index: 0,
  slides: [{ kind: "image", src: "/a.jpg", alt: "A" }],
  caption: { title: "A" },
  label: "A, images",
  onIndexChange: () => {},
  onOpenChange: () => {},
};

describe("ArtworkViewerLazy", () => {
  it("requests nothing of the viewer until a picture shows intent", async () => {
    render(<ArtworkViewerLazy {...PROPS} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(requested).not.toHaveBeenCalled();
    expect(screen.queryByTestId("viewer")).toBeNull();

    await act(async () => {
      await preloadArtworkViewer();
    });
    expect(requested).toHaveBeenCalled();
    expect(await screen.findByTestId("viewer")).toBeInTheDocument();
  });

  it("lets a page without a viewer stop waiting for one", async () => {
    await expect(whenViewerMounted(10)).resolves.toBeUndefined();
  });
});
