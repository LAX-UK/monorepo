// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentUploadField } from "./document-upload-field";

vi.mock("@/hooks/use-upload-object-lifecycle", () => ({
  useUploadObjectLifecycle: () => ({
    uploadFile: vi.fn(async () => ({ uploadObjectId: "up-1", publicUrl: "https://cdn/x.pdf" })),
  }),
}));

afterEach(cleanup);

function Harness({ inputId }: { inputId?: string }) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <>
      <label htmlFor="report-file">Condition report file</label>
      <p id="report-help">A PDF or image.</p>
      <DocumentUploadField
        kind="lot_document"
        inputId={inputId ?? "report-file"}
        describedById="report-help"
        value={value}
        onChange={setValue}
      />
    </>
  );
}

describe("DocumentUploadField", () => {
  it("gives the picker button the field id, so its label and error link find it", () => {
    render(<Harness />);
    const button = screen.getByLabelText("Condition report file");
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("id", "report-file");
    expect(button).toHaveAttribute("aria-describedby", "report-help");
  });

  it("lets a long file name truncate inside the status badge", async () => {
    const { container } = render(<Harness />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const name = `${"very-long-condition-report-".repeat(8)}.pdf`;
    fireEvent.change(input, {
      target: { files: [new File(["x"], name, { type: "application/pdf" })] },
    });
    const label = await waitFor(() => {
      const el = container.querySelector('[data-testid="document-upload-status"]');
      if (!el) throw new Error("no badge yet");
      return el as HTMLElement;
    });
    expect(label).toHaveTextContent("· ready");
    expect(label.className).toContain("min-w-0");
    expect(label.className).toContain("truncate");
    const badge = label.closest("[data-tone]") as HTMLElement;
    expect(badge.className).toContain("min-w-0");
    expect(badge.className).toContain("overflow-hidden");
    expect(badge.className).not.toContain("shrink-0");
  });
});
