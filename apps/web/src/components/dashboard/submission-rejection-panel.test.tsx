import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SubmissionRejectionPanel } from "./submission-rejection-panel";

describe("SubmissionRejectionPanel", () => {
  it("names the outcome, the reason and the resubmit link", () => {
    render(
      <SubmissionRejectionPanel
        submission={{
          id: "s 1",
          status: "rejected",
          rejectionReason: "Out of scope",
          reviewNotes: "Try again",
        }}
      />,
    );
    expect(screen.getByRole("status", { name: "Work not accepted" })).toHaveAttribute(
      "data-tone",
      "danger",
    );
    expect(screen.getByText("Out of scope")).toBeVisible();
    expect(screen.getByRole("link", { name: "Resubmit with updates" })).toHaveAttribute(
      "href",
      "/selling/new?fromRejected=s%201",
    );
  });

  it("renders nothing unless rejected", () => {
    const { container } = render(
      <SubmissionRejectionPanel
        submission={{ id: "s", status: "submitted", rejectionReason: null, reviewNotes: null }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps its h3 heading in the page outline", () => {
    render(
      <SubmissionRejectionPanel
        submission={{ id: "s1", status: "rejected", rejectionReason: null, reviewNotes: null }}
      />,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Work not accepted" })).toBeVisible();
  });
});
