import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ResponsiveImg } from "./responsive-img.js";

const SET = "/_next/image?url=a&w=256&q=75 256w, /_next/image?url=a&w=640&q=75 640w";

describe("ResponsiveImg", () => {
  it("names the resized files and what they mean in layout terms", () => {
    render(<ResponsiveImg src="https://cdn/a.jpg" alt="Harbour" srcSet={SET} sizes="240px" />);
    const img = screen.getByRole("img", { name: "Harbour" });
    expect(img).toHaveAttribute("srcset", SET);
    expect(img).toHaveAttribute("sizes", "240px");
    expect(img).toHaveAttribute("src", "https://cdn/a.jpg");
  });

  it("is a plain image when there is nothing to choose from", () => {
    render(<ResponsiveImg src="https://cdn/a.jpg" alt="" srcSet="" sizes="240px" />);
    const img = document.querySelector("img");
    expect(img).not.toHaveAttribute("srcset");
    expect(img).not.toHaveAttribute("sizes");
  });

  it("falls back once to the original when the resized files are refused, before reporting", () => {
    const onError = vi.fn();
    render(<ResponsiveImg src="https://cdn/a.jpg" alt="Harbour" srcSet={SET} onError={onError} />);
    const img = screen.getByRole("img", { name: "Harbour" });
    fireEvent.error(img);
    expect(onError).not.toHaveBeenCalled();
    expect(img).not.toHaveAttribute("srcset");
    expect(img).toHaveAttribute("src", "https://cdn/a.jpg");
    fireEvent.error(img);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("tells the page once, with the address, that it fell back", () => {
    const onFallback = vi.fn();
    render(
      <ResponsiveImg src="https://cdn/a.jpg" alt="Harbour" srcSet={SET} onFallback={onFallback} />,
    );
    const img = screen.getByRole("img", { name: "Harbour" });
    fireEvent.error(img);
    fireEvent.error(img);
    expect(onFallback).toHaveBeenCalledExactlyOnceWith("https://cdn/a.jpg");
  });

  it("reports an error at once when there were no resized files", () => {
    const onError = vi.fn();
    render(<ResponsiveImg src="https://cdn/a.jpg" alt="Harbour" onError={onError} />);
    fireEvent.error(screen.getByRole("img", { name: "Harbour" }));
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe("ResponsiveImg when the picture cannot load", () => {
  const failTwice = (img: HTMLElement) => {
    fireEvent.error(img);
    fireEvent.error(img);
  };

  it("draws the hatched placeholder in the picture's own box by default", async () => {
    const { container } = render(
      <ResponsiveImg
        src="https://cdn/a.jpg"
        alt="Harbour"
        srcSet={SET}
        className="aspect-[4/3] w-full"
      />,
    );
    failTwice(screen.getByRole("img", { name: "Harbour" }));
    expect(await screen.findByRole("img", { name: "Harbour placeholder" })).toBeTruthy();
    expect(container.firstElementChild?.className).toContain("aspect-[4/3]");
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("keeps the picture's style, id and data attributes on the stand-in box", async () => {
    const { container } = render(
      <ResponsiveImg
        src="https://cdn/a.jpg"
        alt="Harbour"
        id="tile"
        data-lot="7"
        width={400}
        height={300}
        style={{ objectPosition: "10% 20%" }}
      />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    await screen.findByRole("img", { name: "Harbour placeholder" });
    const box = container.firstElementChild as HTMLElement;
    expect(box.id).toBe("tile");
    expect(box.dataset.lot).toBe("7");
    expect(box.style.aspectRatio).toBe("400 / 300");
    expect(box.style.objectPosition).toBe("10% 20%");
  });

  it("is decorative when the picture has no alt text", async () => {
    const { container } = render(<ResponsiveImg src="https://cdn/a.jpg" alt="" />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    await waitFor(() => expect(container.querySelector("svg pattern")).not.toBeNull());
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("[aria-hidden=true]")).toBeTruthy();
  });

  it("draws nothing when asked to hide", () => {
    const { container } = render(
      <ResponsiveImg src="https://cdn/a.jpg" alt="" whenFailed="hide" />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container).toBeEmptyDOMElement();
  });

  it("leaves the decision to a caller that passes its own onError", () => {
    const onError = vi.fn();
    const { container } = render(
      <ResponsiveImg src="https://cdn/a.jpg" alt="" onError={onError} />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it("lets a caller with its own onError still ask for the placeholder", async () => {
    const onError = vi.fn();
    render(
      <ResponsiveImg
        src="https://cdn/a.jpg"
        alt="Harbour"
        onError={onError}
        whenFailed="placeholder"
      />,
    );
    fireEvent.error(screen.getByRole("img", { name: "Harbour" }));
    expect(await screen.findByRole("img", { name: "Harbour placeholder" })).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("tries the resized files again for a new address", () => {
    const { container, rerender } = render(
      <ResponsiveImg src="https://cdn/a.jpg" alt="A" srcSet={SET} />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).not.toHaveAttribute("srcset");
    rerender(<ResponsiveImg src="https://cdn/b.jpg" alt="B" srcSet={SET} />);
    expect(container.querySelector("img")).toHaveAttribute("srcset", SET);
  });
});

/**
 * A browser told to load a different file still reports the old, broken one until the next
 * microtask, so `complete` stays true with no width for a moment after the resized files are
 * dropped. This models that: the element starts broken while it names resized files, and goes
 * back to "loading" only after a microtask once they are removed.
 */
function modelBrowserLoading() {
  type State = { complete: boolean; width: number };
  const states = new WeakMap<HTMLImageElement, State>();
  const proto = HTMLImageElement.prototype;
  const complete = Object.getOwnPropertyDescriptor(proto, "complete");
  const naturalWidth = Object.getOwnPropertyDescriptor(proto, "naturalWidth");
  const removeAttribute = proto.removeAttribute;
  const stateOf = (img: HTMLImageElement): State =>
    states.get(img) ?? { complete: img.hasAttribute("srcset"), width: 0 };
  Object.defineProperty(proto, "complete", {
    configurable: true,
    get(this: HTMLImageElement) {
      return stateOf(this).complete;
    },
  });
  Object.defineProperty(proto, "naturalWidth", {
    configurable: true,
    get(this: HTMLImageElement) {
      return stateOf(this).width;
    },
  });
  proto.removeAttribute = function (this: HTMLImageElement, name: string) {
    removeAttribute.call(this, name);
    if (name === "srcset") {
      states.set(this, { complete: true, width: 0 });
      queueMicrotask(() => states.set(this, { complete: false, width: 0 }));
    }
  };
  return {
    loaded: (img: HTMLImageElement) => states.set(img, { complete: true, width: 640 }),
    restore() {
      if (complete) Object.defineProperty(proto, "complete", complete);
      if (naturalWidth) Object.defineProperty(proto, "naturalWidth", naturalWidth);
      proto.removeAttribute = removeAttribute;
    },
  };
}

describe("ResponsiveImg when the resized file failed before hydration", () => {
  it("tries the original, and the picture stays when it loads", async () => {
    const browser = modelBrowserLoading();
    try {
      const onFallback = vi.fn();
      const onError = vi.fn();
      const { container } = render(
        <ResponsiveImg
          src="https://cdn/a.jpg"
          alt="Harbour"
          srcSet={SET}
          onFallback={onFallback}
          onError={onError}
          whenFailed="placeholder"
        />,
      );
      await act(async () => {});
      const img = container.querySelector("img") as HTMLImageElement;
      expect(onFallback).toHaveBeenCalledExactlyOnceWith("https://cdn/a.jpg");
      expect(img).not.toHaveAttribute("srcset");
      browser.loaded(img);
      fireEvent.load(img);
      expect(container.querySelector("img")).toBe(img);
      expect(onError).not.toHaveBeenCalled();
      expect(container.querySelector("svg pattern")).toBeNull();
    } finally {
      browser.restore();
    }
  });

  it("does not look at the picture again when the parent renders again", async () => {
    const browser = modelBrowserLoading();
    try {
      const onError = vi.fn();
      const { container, rerender } = render(
        <ResponsiveImg src="https://cdn/a.jpg" alt="Harbour" srcSet={SET} onError={onError} />,
      );
      await act(async () => {});
      for (let pass = 0; pass < 3; pass++) {
        rerender(
          <ResponsiveImg src="https://cdn/a.jpg" alt="Harbour" srcSet={SET} onError={onError} />,
        );
      }
      expect(container.querySelector("img")).toBeTruthy();
      expect(onError).not.toHaveBeenCalled();
    } finally {
      browser.restore();
    }
  });

  it("shows the placeholder when the original fails too", async () => {
    const browser = modelBrowserLoading();
    try {
      const { container } = render(
        <ResponsiveImg src="https://cdn/a.jpg" alt="Harbour" srcSet={SET} />,
      );
      await act(async () => {});
      fireEvent.error(container.querySelector("img") as HTMLImageElement);
      expect(await screen.findByRole("img", { name: "Harbour placeholder" })).toBeTruthy();
    } finally {
      browser.restore();
    }
  });
});
