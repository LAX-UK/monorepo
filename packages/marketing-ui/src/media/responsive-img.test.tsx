import { fireEvent, render, screen } from "@testing-library/react";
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

  it("draws the hatched placeholder in the picture's own box by default", () => {
    render(
      <ResponsiveImg
        src="https://cdn/a.jpg"
        alt="Harbour"
        srcSet={SET}
        className="aspect-[4/3] w-full"
      />,
    );
    failTwice(screen.getByRole("img", { name: "Harbour" }));
    const placeholder = screen.getByRole("img", { name: "Harbour placeholder" });
    expect(placeholder.className).toContain("aspect-[4/3]");
    expect(placeholder.className).toContain("relative");
    expect(document.querySelector("img[src]")).toBeNull();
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

  it("lets a caller with its own onError still ask for the placeholder", () => {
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
    expect(screen.getByRole("img", { name: "Harbour placeholder" })).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("catches a picture that failed before hydration, retrying the original first", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    const onFallback = vi.fn();
    try {
      render(
        <ResponsiveImg
          src="https://cdn/a.jpg"
          alt="Harbour"
          srcSet={SET}
          onFallback={onFallback}
        />,
      );
      expect(onFallback).toHaveBeenCalledWith("https://cdn/a.jpg");
      expect(screen.getByRole("img", { name: "Harbour placeholder" })).toBeTruthy();
    } finally {
      if (original) Object.defineProperty(HTMLImageElement.prototype, "complete", original);
    }
  });
});
