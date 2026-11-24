import { ConditionReportRequestForm } from "@/components/sections/artwork/redesign/condition-report-request-form";
import { CONDITION_REPORT_REQUEST_NOTE_MAX } from "@auction/validators";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("ConditionReportRequestForm", () => {
  it("keeps the note at 16px on phones, so iOS does not zoom on focus (CSW-2)", async () => {
    const { container } = render(
      <ConditionReportRequestForm
        onSubmitRequest={vi.fn()}
        submitting={false}
        apiErrorMessage={null}
      />,
    );
    const classes = screen.getByRole("textbox").className.split(/\s+/);
    expect(classes).toContain("text-base");
    expect(classes).toContain("md:text-sm");
    expect(classes).not.toContain("text-sm");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("submits trimmed empty note", async () => {
    const onSubmitRequest = vi.fn().mockResolvedValue(true);
    render(
      <ConditionReportRequestForm
        onSubmitRequest={onSubmitRequest}
        submitting={false}
        apiErrorMessage={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /request condition report/i }));

    await waitFor(() => {
      expect(onSubmitRequest).toHaveBeenCalledWith({ requestNote: "" });
    });
  });

  it("shows field error when note exceeds max length", async () => {
    const onSubmitRequest = vi.fn();
    render(
      <ConditionReportRequestForm
        onSubmitRequest={onSubmitRequest}
        submitting={false}
        apiErrorMessage={null}
      />,
    );

    const textarea = screen.getByRole("textbox");
    const longNote = "x".repeat(CONDITION_REPORT_REQUEST_NOTE_MAX + 1);
    fireEvent.change(textarea, { target: { value: longNote } });
    fireEvent.click(screen.getByRole("button", { name: /request condition report/i }));

    await waitFor(() => {
      expect(screen.getByText(/2000 characters or fewer/i)).toBeInTheDocument();
    });
    expect(onSubmitRequest).not.toHaveBeenCalled();
  });

  it("shows API root error from prop", () => {
    render(
      <ConditionReportRequestForm
        onSubmitRequest={vi.fn()}
        submitting={false}
        apiErrorMessage="Lot not eligible"
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Lot not eligible");
  });
});
