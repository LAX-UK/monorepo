import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./use-application-uploads.client", () => ({
  useApplicationUploads: () => ({
    uploads: [
      { id: "upload-1", name: "sunset.jpg", progress: null, error: "That file is too large." },
    ],
    busy: false,
    add: () => undefined,
    dismiss: () => undefined,
  }),
}));

const { ApplicationWorkStep } = await import("./application-work-step.client");

describe("ApplicationWorkStep, failed upload", () => {
  it("names the X 'Close' with the file for context (CSW-74)", () => {
    const html = renderToStaticMarkup(
      <ApplicationWorkStep
        applicationId={null}
        works={[]}
        errors={{}}
        onWorkChange={() => undefined}
        onRemove={() => undefined}
        onUploaded={() => undefined}
      />,
    );
    expect(html).toContain('aria-label="Close the message about sunset.jpg"');
    expect(html).not.toContain("Dismiss");
  });
});
