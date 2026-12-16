import type { ExportJobView } from "@/lib/exports/types";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExportJobRow } from "./export-job-row";

const job = (patch: Partial<ExportJobView>): ExportJobView =>
  ({
    id: "job-1",
    entityType: "lots",
    format: "csv",
    status: "processing",
    progress: 40,
    phase: "writing",
    processedRows: null,
    totalRows: null,
    filterSummary: null,
    errorMessage: null,
    ...patch,
  }) as ExportJobView;

describe("ExportJobRow", () => {
  it("shows progress as a named bar at the job's percent", () => {
    render(<ExportJobRow job={job({ progress: 40 })} />);
    const bar = screen.getByRole("progressbar", { name: "Export progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "40");
  });

  it("counts rows in full, never shortened", () => {
    render(<ExportJobRow job={job({ processedRows: 123456, totalRows: 1200000 })} />);
    expect(screen.getByText(/123,456 \/ 1,200,000/)).toBeTruthy();
  });

  it("shows no bar once the job is done, and a failure in words", () => {
    const { rerender } = render(<ExportJobRow job={job({ status: "completed" })} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    rerender(<ExportJobRow job={job({ status: "failed", errorMessage: "Could not export." })} />);
    expect(screen.getByText("Could not export.")).toBeTruthy();
  });
});
