/**
 * @deprecated The tooltip primitives live in the kit now: import `Tooltip` and `TooltipProvider`
 * from `@auction/ui/lax/tooltip`. This file only re-exports the kit's Radix wrappers under their
 * old names so existing importers keep working.
 */
export {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../lax/tooltip-primitives.js";
