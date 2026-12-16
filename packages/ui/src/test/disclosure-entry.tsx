import { createRoot } from "react-dom/client";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion.js";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible.js";

/**
 * Browser entry for the resolved motion tests: the real kit Accordion and Collapsible, mounted
 * with real Radix, so the tests see what Radix does to the content node on mount.
 */
type Kind = "accordion" | "collapsible" | "nested" | "forcemount";

function Probe({ kind, open }: { kind: Kind; open: boolean }) {
  if (kind === "nested") {
    return (
      <Accordion type="single" collapsible defaultValue="outer">
        <AccordionItem value="outer">
          <AccordionTrigger id="outer-t">Outer</AccordionTrigger>
          <AccordionContent data-probe="outer">
            <Accordion type="single" collapsible>
              <AccordionItem value="inner">
                <AccordionTrigger id="nested-t">Inner</AccordionTrigger>
                <AccordionContent data-probe="nested">A</AccordionContent>
              </AccordionItem>
            </Accordion>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    );
  }
  if (kind === "forcemount") {
    // The filter rail: always mounted, Radix flips data-state, the app toggles hidden.
    return (
      <Accordion type="single" collapsible>
        <AccordionItem value="a">
          <AccordionTrigger id="forcemount-t">Q</AccordionTrigger>
          <AccordionContent data-probe="forcemount" forceMount>
            A
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    );
  }
  if (kind === "accordion") {
    return (
      <Accordion type="single" collapsible {...(open ? { defaultValue: "a" } : {})}>
        <AccordionItem value="a">
          <AccordionTrigger id="accordion-t">Q</AccordionTrigger>
          <AccordionContent data-probe="accordion">A</AccordionContent>
        </AccordionItem>
      </Accordion>
    );
  }
  return (
    <Collapsible defaultOpen={open}>
      <CollapsibleTrigger id="collapsible-t">Q</CollapsibleTrigger>
      <CollapsibleContent data-probe="collapsible">
        <div data-probe="collapsible-child">A</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

(
  window as unknown as { mountDisclosure: (id: string, kind: string, open: boolean) => void }
).mountDisclosure = (id, kind, open) => {
  const host = document.getElementById(id);
  if (host) createRoot(host).render(<Probe kind={kind as Kind} open={open} />);
};
