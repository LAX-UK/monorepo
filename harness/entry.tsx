import * as React from "react";
import { createRoot } from "react-dom/client";
import { MarketingSideSheet } from "../packages/marketing-ui/src/marketing-side-sheet";
import { SplitFilterSheet } from "../packages/marketing-ui/src/split-filter-sheet";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
} from "../packages/ui/src/components/ui/bottom-sheet";
import { ResponsivePickerShell } from "../packages/ui/src/components/ui/responsive-picker-shell";

const params = new URLSearchParams(location.search);
const sheet = params.get("sheet") ?? "quick-look";
const wantOpen = params.get("open") === "1";

const rows = Array.from({ length: 10 }, (_, i) => `Lot ${i + 1}: Untitled study, oil on canvas`);

function Host({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-page-bg px-4 py-6 text-on-surface">
      <h1 className="font-headline text-2xl">Modern &amp; Contemporary</h1>
      <p className="mt-2 font-body text-sm text-on-surface-variant">
        Thursday 12 March, London. 214 lots.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {rows.slice(0, 6).map((r) => (
          <div key={r} className="h-28 rounded-lg bg-surface-container p-3 text-xs">
            {r}
          </div>
        ))}
      </div>
      <div className="mt-6">{children}</div>
    </main>
  );
}

const triggerClass =
  "inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-label text-sm text-on-primary";

function QuickLook() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setOpen(wantOpen), []);
  return (
    <Host>
      <button type="button" className={triggerClass} onClick={() => setOpen(true)}>
        Quick look
      </button>
      <BottomSheet open={open} onOpenChange={setOpen}>
        <BottomSheetContent>
          <BottomSheetHeader className="px-6 pb-2 text-left">
            <BottomSheetTitle>Untitled study</BottomSheetTitle>
            <BottomSheetDescription>Oil on canvas, 2019. Estimate £2,000 to £3,000.</BottomSheetDescription>
          </BottomSheetHeader>
          <ul className="space-y-2 px-6 pb-6 text-sm">
            {rows.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </BottomSheetContent>
      </BottomSheet>
    </Host>
  );
}

function FilterSheet() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setOpen(wantOpen), []);
  return (
    <Host>
      <SplitFilterSheet
        variant="catalogue"
        open={open}
        onOpenChange={setOpen}
        title="Filters"
        trigger={
          <button type="button" className={triggerClass}>
            Filters
          </button>
        }
        onApply={() => setOpen(false)}
        applyLabel="Show 214 results"
        onReset={() => {}}
      >
        <ul className="space-y-3 px-6 py-4 text-sm">
          {["Painting", "Works on paper", "Sculpture", "Photography", "Prints"].map((c) => (
            <li key={c} className="flex items-center gap-3">
              <input type="checkbox" aria-label={c} /> {c}
            </li>
          ))}
        </ul>
      </SplitFilterSheet>
    </Host>
  );
}

function SideSheet() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setOpen(wantOpen), []);
  return (
    <Host>
      <button type="button" className={triggerClass} onClick={() => setOpen(true)}>
        Send an enquiry
      </button>
      <MarketingSideSheet
        open={open}
        onOpenChange={setOpen}
        title="Send an enquiry"
        description="Tell us which work you are interested in."
        footer={
          <div className="px-6 py-4">
            <button type="button" className={`${triggerClass} w-full justify-center`}>
              Send enquiry
            </button>
          </div>
        }
      >
        <label className="block text-sm">
          Your message
          <textarea className="mt-2 h-28 w-full rounded-md border border-outline-variant p-2" />
        </label>
      </MarketingSideSheet>
    </Host>
  );
}

function Picker() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setOpen(wantOpen), []);
  return (
    <Host>
      <ResponsivePickerShell
        open={open}
        onOpenChange={setOpen}
        sheetTitle="Choose a category"
        trigger={
          <button type="button" className={triggerClass}>
            Category
          </button>
        }
        panel={
          <ul className="space-y-1 p-2 text-sm">
            {["Painting", "Works on paper", "Sculpture", "Photography", "Prints", "Design"].map(
              (c) => (
                <li key={c} className="min-h-11 rounded-md px-3 py-3">
                  {c}
                </li>
              ),
            )}
          </ul>
        }
      />
    </Host>
  );
}

const views: Record<string, () => React.ReactElement> = {
  "quick-look": QuickLook,
  filters: FilterSheet,
  "side-sheet": SideSheet,
  picker: Picker,
};
const View = views[sheet] ?? QuickLook;
createRoot(document.getElementById("root") as HTMLElement).render(<View />);
