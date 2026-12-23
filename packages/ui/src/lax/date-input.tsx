"use client";

import { CalendarDays, Clock } from "lucide-react";
import * as React from "react";
import { Calendar } from "../components/ui/calendar.js";
import { cn } from "../lib/utils.js";
import { useField } from "./field.js";
import { TextInput, type TextInputProps } from "./input.js";
import { ResponsivePicker } from "./responsive-picker.js";

/*
 * A date and a time are typed, not scrolled: both are text fields in the shared field box that
 * read what a person is likely to type, tidy it on blur, and say "no value" (null) while the text
 * is empty or not real. The date adds a calendar to pick from. Neither knows a time zone: a day
 * is a calendar day (`YYYY-MM-DD`) and a time is a wall-clock time (`HH:mm`, 24-hour); a form that
 * schedules a moment states its zone beside the two fields and combines them itself.
 */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const pad = (n: number) => String(n).padStart(2, "0");

function realDay(year: number, month: number, day: number): string | null {
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1) return null;
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * Reads a typed day, day before month, as the staff forms do: `2026-10-24`, `24/10/2026`
 * (`/`, `-`, `.` or spaces split), `24 10 2026`, or `24 Oct 2026` (any month name from its first
 * three letters; commas are ignored). Null when it is not a real day.
 */
export function parseDay(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/,/g, " ");
  if (t === "") return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (iso) return realDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const parts = t.split(/[\s/.-]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const [dayText = "", monthText = "", yearText = ""] = parts;
  const lower = MONTHS.map((name) => name.toLowerCase());
  const month = /^\d+$/.test(monthText)
    ? Number(monthText)
    : lower.indexOf(monthText.slice(0, 3)) + 1;
  if (!/^\d{1,2}$/.test(dayText) || !/^\d{4}$/.test(yearText) || month < 1) return null;
  return realDay(Number(yearText), month, Number(dayText));
}

/** `2026-10-24` as "24 Oct 2026". */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** Reads a typed time: `14:05`, `14.05`, `1405`, `9` (09:00). Null when it is not a real time. */
export function parseTime(text: string): string | null {
  const t = text.trim();
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(t);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = m[2] === undefined ? 0 : Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

const toDate = (day: string): Date => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
};
const fromDate = (date: Date): string =>
  `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The calendar in the lax style: 36px days (44px on touch), ink for the chosen day, a ring for today. */
function LaxCalendar(props: React.ComponentProps<typeof Calendar>) {
  const button =
    "lax-focus inline-flex size-(--cell-size) items-center justify-center rounded-lax-control text-lax-fg hover:bg-lax-hover aria-disabled:text-lax-disabled-fg";
  return (
    <Calendar
      weekStartsOn={1}
      className="bg-transparent p-0 font-lax text-lax-fg [--cell-size:--spacing(9)] pointer-coarse:[--cell-size:--spacing(11)]"
      classNames={{
        month_caption:
          "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size) text-lax-ui font-medium",
        caption_label: "font-lax text-lax-ui font-medium text-lax-fg",
        button_previous: button,
        button_next: button,
        weekday: "flex-1 text-lax-12 font-medium text-lax-muted select-none",
        day: "group/day relative aspect-square size-(--cell-size) p-0 text-center select-none",
        day_button: cn(
          "lax-focus size-(--cell-size) min-w-0 rounded-lax-control font-lax text-lax-ui font-normal text-lax-fg shadow-none",
          "hover:bg-lax-hover hover:text-lax-fg",
          "data-[selected-single=true]:bg-lax-ink data-[selected-single=true]:text-lax-on-ink data-[selected-single=true]:hover:bg-lax-ink-hover",
          "group-data-[focused=true]/day:ring-0 group-data-[focused=true]/day:border-transparent",
        ),
        today:
          "[&>button]:font-semibold [&>button]:shadow-[inset_0_0_0_1px_var(--lax-control-edge)]",
        outside: "[&>button]:text-lax-subtle",
        disabled: "[&>button]:text-lax-disabled-fg [&>button]:hover:bg-transparent",
      }}
      {...props}
    />
  );
}

type TypedProps = Omit<
  TextInputProps,
  "value" | "defaultValue" | "onChange" | "type" | "min" | "max" | "leading"
>;

export type DateInputProps = Omit<TypedProps, "trailing"> & {
  /** `YYYY-MM-DD`, or null when empty. */
  value: string | null;
  /** The day typed or picked, or null while the text is empty or not a real date. */
  onValueChange: (day: string | null) => void;
  /** Earliest and latest days the calendar offers, as `YYYY-MM-DD`. */
  min?: string;
  max?: string;
  /** Leaves out the calendar button, for a date typed from a document (a date of birth). */
  noCalendar?: boolean;
};

/**
 * A date typed as text with a calendar to pick from. While focused the text stays exactly as
 * typed; on blur it is tidied to "24 Oct 2026" when it reads as a real date. The calendar button
 * is a 44px target on touch. Label, hint and error come from the surrounding `Field`.
 */
export const DateInput = React.forwardRef<HTMLInputElement, DateInputProps>(
  (
    {
      value,
      onValueChange,
      min,
      max,
      noCalendar = false,
      onBlur,
      placeholder = "e.g. 24 Oct 2026",
      disabled,
      className,
      ...props
    },
    ref,
  ) => {
    const field = useField();
    const [text, setText] = React.useState(() => (value ? formatDay(value) : ""));
    const [open, setOpen] = React.useState(false);
    const calendarId = React.useId();
    const lastEmitted = React.useRef<string | null>(value);
    const isDisabled = disabled ?? field?.disabled ?? false;

    React.useEffect(() => {
      if (value === lastEmitted.current) return;
      lastEmitted.current = value;
      setText(value ? formatDay(value) : "");
    }, [value]);

    const emit = (day: string | null) => {
      lastEmitted.current = day;
      onValueChange(day);
    };

    // A typed day outside min/max reads as no value, like unreadable text; the text stays.
    const inRange = (day: string) => (!min || day >= min) && (!max || day <= max);

    const selected = value ? toDate(value) : undefined;
    const matchers = [
      ...(min ? [{ before: toDate(min) }] : []),
      ...(max ? [{ after: toDate(max) }] : []),
    ];

    return (
      <TextInput
        ref={ref}
        type="text"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        disabled={isDisabled}
        className={cn("tabular-nums", className)}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const typed = parseDay(event.target.value);
          emit(typed !== null && inRange(typed) ? typed : null);
        }}
        onBlur={(event) => {
          const day = parseDay(text);
          if (day && inRange(day)) setText(formatDay(day));
          onBlur?.(event);
        }}
        trailing={
          noCalendar || field?.readOnly ? null : (
            <ResponsivePicker
              open={open}
              onOpenChange={setOpen}
              contentId={calendarId}
              sheetTitle={props["aria-label"] ?? "Choose a date"}
              popoverLabel="Calendar"
              {...(!props["aria-label"] && field ? { labelledBy: field.labelId } : {})}
              popoverAlign="end"
              popoverClassName="w-auto p-3"
              trigger={
                <button
                  type="button"
                  data-slot="date-input-calendar-button"
                  aria-label="Choose from a calendar"
                  aria-haspopup="dialog"
                  aria-expanded={open}
                  aria-controls={open ? calendarId : undefined}
                  disabled={isDisabled}
                  className={cn(
                    "lax-focus lax-target -mr-1.5 inline-grid size-7 shrink-0 place-items-center rounded-lax-control text-lax-muted",
                    "hover:bg-lax-hover hover:text-lax-fg disabled:pointer-events-none disabled:text-lax-disabled-fg",
                    "[&_svg]:text-current",
                  )}
                >
                  <CalendarDays aria-hidden />
                </button>
              }
            >
              <div className="flex justify-center p-3">
                <LaxCalendar
                  mode="single"
                  selected={selected}
                  {...(selected ? { defaultMonth: selected } : {})}
                  {...(matchers.length ? { disabled: matchers } : {})}
                  onSelect={(date: Date | undefined) => {
                    if (!date) return;
                    const day = fromDate(date);
                    setText(formatDay(day));
                    emit(day);
                    setOpen(false);
                  }}
                />
              </div>
            </ResponsivePicker>
          )
        }
        {...props}
      />
    );
  },
);
DateInput.displayName = "DateInput";

export type TimeInputProps = Omit<TypedProps, "trailing" | "inputMode"> & {
  /** `HH:mm` on the 24-hour clock, or null when empty. */
  value: string | null;
  /** The time typed, or null while the text is empty or not a real time. */
  onValueChange: (time: string | null) => void;
};

/**
 * A 24-hour time typed as text: "14:05", "1405", "14.05" or "9" (09:00). Tidied to `HH:mm` on
 * blur. Not the browser's time control, so it looks and reads the same everywhere and never
 * switches to a 12-hour clock; give it a visible hint such as "24-hour" in the field's
 * description. Label, hint and error come from the surrounding `Field`.
 */
export const TimeInput = React.forwardRef<HTMLInputElement, TimeInputProps>(
  (
    { value, onValueChange, onBlur, placeholder = "14:05", className, boxClassName, ...props },
    ref,
  ) => {
    const [text, setText] = React.useState(value ?? "");
    const lastEmitted = React.useRef<string | null>(value);

    React.useEffect(() => {
      if (value === lastEmitted.current) return;
      lastEmitted.current = value;
      setText(value ?? "");
    }, [value]);

    return (
      <TextInput
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        leading={<Clock aria-hidden />}
        className={cn("tabular-nums", className)}
        {...(boxClassName ? { boxClassName } : {})}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const time = parseTime(event.target.value);
          lastEmitted.current = time;
          onValueChange(time);
        }}
        onBlur={(event) => {
          const time = parseTime(text);
          if (time) setText(time);
          onBlur?.(event);
        }}
        {...props}
      />
    );
  },
);
TimeInput.displayName = "TimeInput";
