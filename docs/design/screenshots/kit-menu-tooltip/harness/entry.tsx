import { createRoot } from "react-dom/client";
import { LaxDensityProvider } from "../../../../../packages/ui/src/lax/density.js";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "../../../../../packages/ui/src/lax/menu.js";
import { Tooltip, TooltipProvider } from "../../../../../packages/ui/src/lax/tooltip.js";

// Sample content only. `product` picks the density the way the two shells do: lax bid is the
// client density, Bid admin is the staff density.
const product =
  new URLSearchParams(location.search).get("product") === "admin" ? "staff" : "client";

function Page() {
  return (
    <LaxDensityProvider density={product}>
      <TooltipProvider>
        <div className="flex gap-6 p-6 font-lax text-lax-fg" data-lax-ui="">
          <Menu>
            <MenuTrigger asChild>
              <button
                type="button"
                id="menu-trigger"
                className="rounded-lax-control border border-lax-line px-3 py-2"
              >
                Lot actions
              </button>
            </MenuTrigger>
            <MenuContent align="start">
              <MenuLabel>Spring sale, lot 12</MenuLabel>
              <MenuItem shortcut="e">Edit lot</MenuItem>
              <MenuItem>Move to another sale</MenuItem>
              <MenuItem disabled>Withdraw lot</MenuItem>
              <MenuSeparator />
              <MenuItem tone="danger">Delete lot</MenuItem>
            </MenuContent>
          </Menu>
          <Tooltip label="Copy the lot link" shortcut="C" side="bottom">
            <button
              type="button"
              id="tip-trigger"
              aria-label="Copy link"
              className="rounded-lax-control border border-lax-line px-3 py-2"
            >
              Copy
            </button>
          </Tooltip>
        </div>
      </TooltipProvider>
    </LaxDensityProvider>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<Page />);
