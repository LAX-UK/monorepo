import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ArtistPortraitFrame } from "./artist-portrait-frame";

vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    sizes: _sizes,
    unoptimized: _unoptimized,
    ...props
  }: ComponentProps<"img"> & {
    fill?: boolean;
    priority?: boolean;
    sizes?: string;
    unoptimized?: boolean;
  }) => (
    // biome-ignore lint/a11y/useAltText: alt is supplied by the component under test.
    <img {...props} />
  ),
}));

beforeAll(() => {
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
});

const props = { src: "/gone.jpg", alt: "Portrait of Ada Cole", monogram: "AC", sizes: "10rem" };

describe("ArtistPortraitFrame", () => {
  it("keeps the hatch and monogram on a failed portrait, as artist cards do", () => {
    render(<ArtistPortraitFrame {...props} />);
    fireEvent.error(screen.getByAltText(props.alt));

    expect(screen.queryByAltText(props.alt)).not.toBeInTheDocument();
    expect(screen.getByText("AC")).toBeInTheDocument();
  });

  it("removes the picture and the monogram with whenFailed hide, for the detail hero", () => {
    const { container } = render(<ArtistPortraitFrame {...props} whenFailed="hide" />);
    fireEvent.error(screen.getByAltText(props.alt));

    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByText("AC")).not.toBeInTheDocument();
  });
});
