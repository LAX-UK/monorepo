/** @vitest-environment jsdom */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./use-application-uploads.client", () => ({
  useApplicationUploads: () => ({ uploads: [], busy: false, add: vi.fn(), dismiss: vi.fn() }),
}));

const { ApplicationWorkStep } = await import("./application-work-step.client");

afterEach(cleanup);

const work = (imageUrl: string | null) => ({
  mediaKey: "k1",
  imageUrl,
  width: null,
  height: null,
  title: "Tide",
  year: "",
  medium: "",
  size: "",
  kind: "" as const,
});

const show = (imageUrl: string | null) =>
  render(
    <ApplicationWorkStep
      applicationId="app-1"
      works={[work(imageUrl)]}
      errors={{}}
      onWorkChange={vi.fn()}
      onRemove={vi.fn()}
      onUploaded={vi.fn()}
    />,
  );

describe("application work picture", () => {
  it("shows the hatch before a picture is uploaded", () => {
    const { container } = show(null);
    const frame = container.querySelector("li .aspect-square");
    expect(frame?.querySelector("img")).toBeNull();
    expect(frame?.querySelector("svg pattern")).not.toBeNull();
  });

  it("shows the hatch, not a broken picture, when the preview fails", () => {
    const { container } = show("/gone.webp");
    const frame = container.querySelector("li .aspect-square");
    const img = frame?.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(frame?.querySelector("img")).toBeNull();
    expect(frame?.querySelector("svg pattern")).not.toBeNull();
  });
});
