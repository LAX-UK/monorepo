import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import { LaxDensityProvider } from "../../../../../packages/ui/src/lax/density.js";
import { EmptyState } from "../../../../../packages/ui/src/lax/empty-state.js";
import { StatusBadge } from "../../../../../packages/ui/src/lax/status-badge.js";
import { Switch } from "../../../../../packages/ui/src/lax/switch.js";
import { SegmentedControl, TabNav } from "../../../../../packages/ui/src/lax/tab-nav.js";
import { Toaster } from "../../../../../packages/ui/src/lax/toaster.js";

// Sample content only. The component under test is picked by `?piece=`, the density by `?product=`
// the way the two shells do it: lax bid is the client density, Bid admin the staff density.
const params = new URLSearchParams(location.search);
const density = params.get("product") === "admin" ? "staff" : "client";
const piece = params.get("piece");

const TABS = [
  { id: "lots", label: "Lots", href: "#lots", count: 24 },
  { id: "bids", label: "Bids", href: "#bids", count: 3, countTone: "attention" as const },
  { id: "documents", label: "Documents", href: "#documents" },
  { id: "activity", label: "Activity", href: "#activity" },
];

function Piece() {
  switch (piece) {
    case "switch":
      return (
        <div className="flex flex-col gap-4">
          {/* biome-ignore lint/a11y/noLabelWithoutControl: sample row; the switch is named by aria-label */}
          <label className="flex items-center gap-3 text-lax-14">
            <Switch defaultChecked aria-label="Email me when I am outbid" />
            Email me when I am outbid
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: sample row; the switch is named by aria-label */}
          <label className="flex items-center gap-3 text-lax-14">
            <Switch aria-label="Weekly sale digest" />
            Weekly sale digest
          </label>
          {/* biome-ignore lint/a11y/noLabelWithoutControl: sample row; the switch is named by aria-label */}
          <label className="flex items-center gap-3 text-lax-14">
            <Switch
              checked
              disabled
              aria-label="Bid receipts"
              lockedReason="Required while you are bidding"
            />
            Bid receipts
          </label>
        </div>
      );
    case "segmented":
      return (
        <div className="flex flex-col gap-4">
          <SegmentedControl
            label="Lot layout"
            value="grid"
            onValueChange={() => {}}
            options={[
              { value: "grid", label: "Grid" },
              { value: "list", label: "List" },
              { value: "table", label: "Table" },
            ]}
          />
          <SegmentedControl
            size="md"
            label="Period"
            value="week"
            onValueChange={() => {}}
            options={[
              { value: "day", label: "Day" },
              { value: "week", label: "Week" },
              { value: "month", label: "Month" },
            ]}
          />
        </div>
      );
    case "tabs":
      return (
        <div className="flex flex-col gap-6">
          <TabNav
            items={TABS}
            activeId="bids"
            label="Sale sections"
            Link={({ href, children, ...rest }) => (
              <a href={href} {...rest}>
                {children}
              </a>
            )}
          />
          <TabNav
            overflow="scroll"
            items={TABS}
            activeId="lots"
            label="Sale sections, scrolling"
            Link={({ href, children, ...rest }) => (
              <a href={href} {...rest}>
                {children}
              </a>
            )}
          />
        </div>
      );
    case "toast":
      return <Toaster density={density} />;
    case "empty":
      return (
        <EmptyState
          illustration="gavel"
          layout="inline"
          title="No bids yet"
          description="Bids you place on a live sale appear here, with the lot and your limit."
        />
      );
    case "badge":
      return (
        <div className="flex flex-wrap gap-3">
          <StatusBadge tone="live" shape="dot" live>
            Live
          </StatusBadge>
          <StatusBadge tone="success">Paid</StatusBadge>
          <StatusBadge tone="warning">Payment due</StatusBadge>
          <StatusBadge tone="danger">Overdue</StatusBadge>
          <StatusBadge tone="neutral">Draft</StatusBadge>
        </div>
      );
    default:
      return null;
  }
}

function Page() {
  return (
    <LaxDensityProvider density={density}>
      <div className="p-6 font-lax text-lax-fg" data-lax-ui="">
        <Piece />
      </div>
    </LaxDensityProvider>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<Page />);
if (piece === "toast") {
  setTimeout(() => {
    toast.success("Bid placed", { description: "You are the highest bidder on lot 12." });
  }, 50);
}
