import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExportConfirmSheet } from "./export-confirm-sheet";

const base = {
  open: true,
  onOpenChange: vi.fn(),
  entityType: "lots" as const,
  filters: {},
  onConfirm: vi.fn(),
};

describe("ExportConfirmSheet estimate", () => {
  it("asks for a recent sign-in when the estimate needs one", () => {
    render(<ExportConfirmSheet {...base} estimateNeedsSignIn />);
    expect(screen.getByText(/Confirm it's you to see the row estimate/)).toBeTruthy();
  });

  it("shows the row count when there is one", () => {
    render(<ExportConfirmSheet {...base} estimatedRows={1200} />);
    expect(screen.getByText(/~1,200 rows/)).toBeTruthy();
  });
});
