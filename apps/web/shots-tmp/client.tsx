import { Checkbox } from "@auction/ui/lax/checkbox";
import { RadioGroup, RadioOption } from "@auction/ui/lax/radio-group";
import { TooltipProvider } from "@auction/ui/lax/tooltip";
import { createRoot } from "react-dom/client";
import { SheetChoices } from "../src/components/admin/kit/sheet-choices";
import { SheetFields } from "../src/components/admin/kit/sheet-fields";
import { AtDensity, SheetDensitiesProvider } from "../src/components/admin/kit/sheet-frame";
import { SheetMenuChoices } from "../src/components/admin/kit/sheet-menus";
import { SheetPanels } from "../src/components/admin/kit/sheet-panels";

/** The checkbox and the radio side by side, for the sibling comparison. */
function Siblings({ density }: { density: "staff" | "client" }) {
  return (
    <AtDensity density={density}>
      <div
        className="flex items-center gap-6 rounded-lax-card border border-lax-line p-4"
        data-siblings={density}
      >
        <Checkbox aria-label="off" />
        <Checkbox aria-label="on" defaultChecked />
        <Checkbox aria-label="disabled" disabled />
        <Checkbox aria-label="disabled on" disabled defaultChecked />
        <RadioGroup aria-label="siblings" defaultValue="b" layout="horizontal" className="gap-x-6">
          <RadioOption value="a" label="Off" />
          <RadioOption value="b" label="On" />
          <RadioOption value="c" label="Disabled" disabled />
        </RadioGroup>
      </div>
    </AtDensity>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(
  <TooltipProvider>
    <SheetDensitiesProvider densities={["staff", "client"]}>
      <main
        data-lax-ui=""
        className="mx-auto flex max-w-[1120px] flex-col gap-6 bg-lax-page p-4 text-lax-fg md:p-8"
      >
        <Siblings density="staff" />
        <Siblings density="client" />
        <SheetFields />
        <SheetChoices />
        <SheetMenuChoices />
        <SheetPanels />
      </main>
    </SheetDensitiesProvider>
  </TooltipProvider>,
);
