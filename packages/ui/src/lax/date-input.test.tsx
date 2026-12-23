import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { DateInput, TimeInput, formatDay, parseDay, parseTime } from "./date-input.js";
import { Field } from "./field.js";

describe("parseDay / formatDay", () => {
  it("reads ISO, day-first numeric and written dates", () => {
    expect(parseDay("2026-10-24")).toBe("2026-10-24");
    expect(parseDay("24/10/2026")).toBe("2026-10-24");
    expect(parseDay("4.1.2027")).toBe("2027-01-04");
    expect(parseDay("24 Oct 2026")).toBe("2026-10-24");
    expect(parseDay(" 3 september 2026 ")).toBe("2026-09-03");
  });
  it.each([
    ["24 Oct 2026", "2026-10-24"],
    ["24 october 2026", "2026-10-24"],
    ["24/10/2026", "2026-10-24"],
    ["24-10-2026", "2026-10-24"],
    ["24.10.2026", "2026-10-24"],
    ["24 10 2026", "2026-10-24"],
    ["24 Oct, 2026", "2026-10-24"],
    ["2026-10-24", "2026-10-24"],
    ["1 Mar 2028", "2028-03-01"],
  ])("reads %s as the staff forms do", (text, day) => {
    expect(parseDay(text)).toBe(day);
  });
  it.each([["31 Feb 2026"], ["10/24/2026"], ["24 Oct"], ["tomorrow"], ["  "]])(
    "refuses %s rather than guessing",
    (text) => {
      expect(parseDay(text)).toBeNull();
    },
  );
  it("rejects what is not a real day", () => {
    for (const bad of ["", "31/02/2026", "2026-13-01", "24 Foo 2026", "soon", "24/10/26"]) {
      expect(parseDay(bad)).toBeNull();
    }
  });
  it("formats as D Mon YYYY", () => {
    expect(formatDay("2026-10-04")).toBe("4 Oct 2026");
  });
});

describe("parseTime", () => {
  it("reads 24-hour times typed several ways", () => {
    expect(parseTime("14:05")).toBe("14:05");
    expect(parseTime("1405")).toBe("14:05");
    expect(parseTime("14.05")).toBe("14:05");
    expect(parseTime("9")).toBe("09:00");
    expect(parseTime("905")).toBe("09:05");
    expect(parseTime("00:00")).toBe("00:00");
  });
  it("rejects what is not a time", () => {
    for (const bad of ["", "24:00", "12:60", "ab", "9:5", "2:30pm"]) {
      expect(parseTime(bad)).toBeNull();
    }
  });
});

function DateExample(
  props: Partial<React.ComponentProps<typeof DateInput>> & { initial?: string | null },
) {
  const { initial = null, ...rest } = props;
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <DateInput aria-label="Date" value={value} onValueChange={setValue} {...rest} />
      <output data-testid="value">{String(value)}</output>
    </>
  );
}

const dateBox = () => screen.getByRole("textbox", { name: "Date" });

describe("DateInput", () => {
  it("shows the day as typed text and tidies it on blur", () => {
    render(<DateExample />);
    fireEvent.change(dateBox(), { target: { value: "24/10/2026" } });
    expect(screen.getByTestId("value").textContent).toBe("2026-10-24");
    expect(dateBox()).toHaveValue("24/10/2026");
    fireEvent.blur(dateBox());
    expect(dateBox()).toHaveValue("24 Oct 2026");
  });

  it("says null while the text is empty or not a real date, and keeps the text", () => {
    render(<DateExample initial="2026-10-24" />);
    expect(dateBox()).toHaveValue("24 Oct 2026");
    fireEvent.change(dateBox(), { target: { value: "31/02/2026" } });
    expect(screen.getByTestId("value").textContent).toBe("null");
    fireEvent.blur(dateBox());
    expect(dateBox()).toHaveValue("31/02/2026");
  });

  it("treats a typed day outside min and max like unreadable text: no value, text kept", () => {
    render(<DateExample initial="2026-10-24" min="2026-10-01" max="2026-10-31" />);
    fireEvent.change(dateBox(), { target: { value: "2/11/2026" } });
    expect(screen.getByTestId("value").textContent).toBe("null");
    fireEvent.blur(dateBox());
    expect(dateBox()).toHaveValue("2/11/2026");
    fireEvent.change(dateBox(), { target: { value: "30/09/2026" } });
    expect(screen.getByTestId("value").textContent).toBe("null");
    fireEvent.change(dateBox(), { target: { value: "31/10/2026" } });
    expect(screen.getByTestId("value").textContent).toBe("2026-10-31");
  });

  it("follows a value set from outside", () => {
    const { rerender } = render(
      <DateInput aria-label="Date" value="2026-10-24" onValueChange={vi.fn()} />,
    );
    rerender(<DateInput aria-label="Date" value="2026-11-02" onValueChange={vi.fn()} />);
    expect(dateBox()).toHaveValue("2 Nov 2026");
    rerender(<DateInput aria-label="Date" value={null} onValueChange={vi.fn()} />);
    expect(dateBox()).toHaveValue("");
  });

  it("opens a calendar from a named button, picks a day, closes and returns focus", async () => {
    render(<DateExample initial="2026-10-24" />);
    const open = screen.getByRole("button", { name: "Choose from a calendar" });
    fireEvent.click(open);
    expect(screen.getByRole("dialog", { name: "Calendar" })).toBeInTheDocument();
    const day = document.querySelector<HTMLElement>('button[data-day="2026-10-27"]');
    expect(day).not.toBeNull();
    fireEvent.click(day as HTMLElement);
    expect(screen.getByTestId("value").textContent).toBe("2026-10-27");
    expect(dateBox()).toHaveValue("27 Oct 2026");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(open).toHaveFocus());
  });

  it("does not offer days outside min and max", () => {
    render(<DateExample initial="2026-10-24" min="2026-10-20" max="2026-10-28" />);
    fireEvent.click(screen.getByRole("button", { name: "Choose from a calendar" }));
    expect(document.querySelector('button[data-day="2026-10-19"]')).toBeDisabled();
    expect(document.querySelector('button[data-day="2026-10-29"]')).toBeDisabled();
    expect(document.querySelector('button[data-day="2026-10-24"]')).toBeEnabled();
  });

  it("can leave out the calendar, and be disabled", () => {
    const { rerender } = render(<DateExample noCalendar />);
    expect(
      screen.queryByRole("button", { name: "Choose from a calendar" }),
    ).not.toBeInTheDocument();
    rerender(<DateExample disabled key="d" />);
    expect(dateBox()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Choose from a calendar" })).toBeDisabled();
  });

  it("reads its label, hint and error from a Field, in the shared field box", () => {
    render(
      <Field label="Date of sale" description="Day the sale opens" error="Choose a date">
        <DateInput value={null} onValueChange={vi.fn()} />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Date of sale" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Day the sale opens Choose a date");
    expect(input).toHaveAttribute("aria-required", "true");
    expect(input.parentElement?.className).toContain("border-lax-control-edge");
    expect(input.parentElement?.className).toContain("rounded-lax-control");
  });

  it("has no axe violations closed or open", async () => {
    const { container } = render(<DateExample initial="2026-10-24" />);
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Choose from a calendar" }));
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

function TimeExample(
  props: Partial<React.ComponentProps<typeof TimeInput>> & { initial?: string | null },
) {
  const { initial = null, ...rest } = props;
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <TimeInput aria-label="Time" value={value} onValueChange={setValue} {...rest} />
      <output data-testid="value">{String(value)}</output>
    </>
  );
}
const timeBox = () => screen.getByRole("textbox", { name: "Time" });

describe("TimeInput", () => {
  it("is a numeric text field with a clock icon, not the browser's time control", () => {
    render(<TimeExample />);
    expect(timeBox()).toHaveAttribute("type", "text");
    expect(timeBox()).toHaveAttribute("inputmode", "numeric");
    expect(timeBox()).toHaveAttribute("placeholder", "14:05");
    expect(timeBox().parentElement?.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("reads what is typed and tidies it on blur", () => {
    render(<TimeExample />);
    fireEvent.change(timeBox(), { target: { value: "905" } });
    expect(screen.getByTestId("value").textContent).toBe("09:05");
    expect(timeBox()).toHaveValue("905");
    fireEvent.blur(timeBox());
    expect(timeBox()).toHaveValue("09:05");
  });

  it("says null for an unreal time and keeps the text", () => {
    render(<TimeExample initial="09:05" />);
    expect(timeBox()).toHaveValue("09:05");
    fireEvent.change(timeBox(), { target: { value: "25:00" } });
    expect(screen.getByTestId("value").textContent).toBe("null");
    fireEvent.blur(timeBox());
    expect(timeBox()).toHaveValue("25:00");
  });

  it("follows a value set from outside and can be disabled", () => {
    const { rerender } = render(
      <TimeInput aria-label="Time" value="10:00" onValueChange={vi.fn()} />,
    );
    rerender(<TimeInput aria-label="Time" value="11:30" onValueChange={vi.fn()} disabled />);
    expect(timeBox()).toHaveValue("11:30");
    expect(timeBox()).toBeDisabled();
  });

  it("reads its label and error from a Field", async () => {
    const { container } = render(
      <Field label="Start time" description="24-hour clock" error="Enter a time">
        <TimeInput value={null} onValueChange={vi.fn()} />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Start time" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("24-hour clock Enter a time");
    expect(await axeViolations(container)).toEqual([]);
  });
});
