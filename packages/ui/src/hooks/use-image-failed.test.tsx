import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useBrokenImageRef, useImageFailed } from "./use-image-failed.js";

function Probe({ src }: { src: string }) {
  const { failed, ref, onError } = useImageFailed(src);
  return failed ? <p>fallback</p> : <img ref={ref} onError={onError} src={src} alt="" />;
}

function setLoadState(img: HTMLImageElement, complete: boolean, naturalWidth: number) {
  Object.defineProperty(img, "complete", { configurable: true, value: complete });
  Object.defineProperty(img, "naturalWidth", { configurable: true, value: naturalWidth });
}

describe("useImageFailed", () => {
  it("reports a failure that fires after hydration", () => {
    const { container } = render(<Probe src="/gone.jpg" />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(screen.getByText("fallback")).toBeTruthy();
  });

  it("reports an image that failed before hydration, which never fires onError again", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    try {
      render(<Probe src="/gone.jpg" />);
      expect(screen.getByText("fallback")).toBeTruthy();
    } finally {
      if (original) Object.defineProperty(HTMLImageElement.prototype, "complete", original);
    }
  });

  it("leaves a picture that loaded alone", () => {
    const { container } = render(<Probe src="/a.jpg" />);
    const img = container.querySelector("img") as HTMLImageElement;
    setLoadState(img, true, 640);
    expect(screen.queryByText("fallback")).toBeNull();
    expect(img).toBeTruthy();
  });

  it("tries a new address again", () => {
    const { container, rerender } = render(<Probe src="/gone.jpg" />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(screen.getByText("fallback")).toBeTruthy();
    rerender(<Probe src="/other.jpg" />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/other.jpg");
  });

  it("never reports a missing address as failed", () => {
    const { result } = renderHook(() => useImageFailed(null));
    act(() => result.current.onError());
    expect(result.current.failed).toBe(false);
  });
});

describe("useBrokenImageRef", () => {
  it("calls back only for an image that finished without a width", () => {
    const onBroken = vi.fn();
    const { result } = renderHook(() => useBrokenImageRef(onBroken));
    const img = document.createElement("img");
    setLoadState(img, false, 0);
    result.current(img);
    setLoadState(img, true, 640);
    result.current(img);
    result.current(null);
    expect(onBroken).not.toHaveBeenCalled();
    setLoadState(img, true, 0);
    result.current(img);
    expect(onBroken).toHaveBeenCalledTimes(1);
  });
});
