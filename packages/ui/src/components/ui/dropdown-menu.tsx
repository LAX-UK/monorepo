/**
 * @deprecated The menu primitives live in the kit now: import from `@auction/ui/lax/menu` for
 * `Menu`, `MenuItem` and friends. This file only re-exports the kit's Radix wrappers under their
 * old names so existing importers keep working.
 */
export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../../lax/menu-primitives.js";
