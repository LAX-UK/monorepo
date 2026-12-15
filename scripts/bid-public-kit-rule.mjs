/**
 * Which files must build on the LAX kit (`@auction/ui/lax`) instead of the older `@auction/ui`
 * elements that Shop, lax.art and LAX Account still share.
 *
 * Applies to Bid's whole public surface: the marketing, client and task routes, and the shared
 * components and lib outside the Bid admin folders. Rejects the older Button, Badge, Alert, Tabs
 * and Input, plus Dialog, Sheet, BottomSheet, Skeleton, RadioGroup, the badge family, Label,
 * PasswordInput, Checkbox, Select, Tooltip and DropdownMenu, whether imported from their own path
 * or (for the first five) from the package root. The older Button is rejected in every other
 * non-admin file too. Tests are exempt.
 */
const PUBLIC_PREFIXES = [
  "app/(marketing)/",
  "app/(client)/",
  "app/(task)/",
  "components/",
  "lib/",
];
const PUBLIC_FILES = new Set([
  "components/layout/header-auth-chip.tsx",
  "components/layout/header-search.tsx",
  "components/layout/header-user-menu.tsx",
  "components/layout/notification-bell.tsx",
  "components/layout/logout-button.tsx",
]);
/** The signed-in checkout belongs to the client workspace, not the public site. */
const EXEMPT_PREFIXES = [
  "components/sections/checkout/",
  "components/admin/",
  "lib/admin/",
];

/**
 * The older Button is also barred from the rest of Bid's client, task and marketing code. Only the
 * staff tools keep it for now (they have their own button).
 */
const ADMIN_PREFIXES = ["components/admin/", "app/admin/"];

/** The older element and its kit replacement, by the name it is imported under. */
export const OLDER_ELEMENTS = {
  Button: "Button from @auction/ui/lax",
  Badge: "StatusBadge or Count from @auction/ui/lax",
  Alert: "Notice from @auction/ui/lax",
  Tabs: "TabNav from @auction/ui/lax",
  Input: "Field with TextInput from @auction/ui/lax",
  Dialog: "Dialog or ConfirmDialog from @auction/ui/lax",
  Sheet: "Drawer or DrawerPanel from @auction/ui/lax",
  BottomSheet: "Drawer or DrawerPanel from @auction/ui/lax",
  Skeleton: "Skeleton or PageSkeleton from @auction/ui/lax",
  RadioGroup: "RadioGroup from @auction/ui/lax",
  DotStatusPill: "StatusBadge from @auction/ui/lax",
  LiveBadge: "StatusBadge from @auction/ui/lax",
  LotAuctionTypePill: "StatusBadge from @auction/ui/lax",
  Label: "Field from @auction/ui/lax",
  PasswordInput: "PasswordInput from @auction/ui/lax",
  Checkbox: "Checkbox from @auction/ui/lax",
  Select: "SelectMenu or NativeSelect from @auction/ui/lax",
  Tooltip: "Tooltip from @auction/ui/lax",
  DropdownMenu: "Menu from @auction/ui/lax",
};

/** The older elements this rule covered before the whole public surface was added. */
const ORIGINAL_ELEMENTS = new Set([
  "Button",
  "Badge",
  "Alert",
  "Tabs",
  "Input",
]);
const ORIGINAL_PREFIXES = [
  "app/(marketing)/",
  "components/marketing/",
  "components/sections/",
  "components/bid/",
];

/**
 * Whether a use may be accepted through the kit-adoption baseline instead of the allowlist. The
 * older Button never is: it stays a hard ban in every non-admin file, as before the wider scope.
 * Of the rest, only uses in the newly covered scope (a module or a folder this rule did not cover
 * before) are baselined.
 */
export function isNewCoverage(rel, element) {
  if (element === "Button") return false;
  return (
    !ORIGINAL_ELEMENTS.has(element) ||
    !(ORIGINAL_PREFIXES.some((p) => rel.startsWith(p)) || PUBLIC_FILES.has(rel))
  );
}

const MODULE_PATHS = {
  "@auction/ui/components/button": "Button",
  "@auction/ui/components/badge": "Badge",
  "@auction/ui/components/alert": "Alert",
  "@auction/ui/components/tabs": "Tabs",
  "@auction/ui/components/input": "Input",
  // The loading wrapper around the older Button (LoadingButton, AsyncButton).
  "@auction/ui/components/loading-button": "Button",
  "@auction/ui/components/dialog": "Dialog",
  "@auction/ui/components/sheet": "Sheet",
  "@auction/ui/components/bottom-sheet": "BottomSheet",
  "@auction/ui/components/skeleton": "Skeleton",
  "@auction/ui/components/radio-group": "RadioGroup",
  "@auction/ui/components/dot-status-pill": "DotStatusPill",
  "@auction/ui/components/live-badge": "LiveBadge",
  "@auction/ui/components/lot-auction-type-pill": "LotAuctionTypePill",
  "@auction/ui/components/label": "Label",
  "@auction/ui/components/password-input": "PasswordInput",
  "@auction/ui/components/checkbox": "Checkbox",
  "@auction/ui/components/select": "Select",
  "@auction/ui/components/tooltip": "Tooltip",
  "@auction/ui/components/dropdown-menu": "DropdownMenu",
};
/** Modules whose every import is the older element, whatever the exported name is. */
const WHOLE_MODULE_ELEMENTS = new Set([
  "@auction/ui/components/loading-button",
  "@auction/ui/components/dialog",
  "@auction/ui/components/sheet",
  "@auction/ui/components/bottom-sheet",
  "@auction/ui/components/skeleton",
  "@auction/ui/components/radio-group",
  "@auction/ui/components/dot-status-pill",
  "@auction/ui/components/live-badge",
  "@auction/ui/components/lot-auction-type-pill",
  "@auction/ui/components/label",
  "@auction/ui/components/password-input",
  "@auction/ui/components/checkbox",
  "@auction/ui/components/select",
  "@auction/ui/components/tooltip",
  "@auction/ui/components/dropdown-menu",
]);
const ROOT_NAMES = {
  Button: "Button",
  Badge: "Badge",
  Alert: "Alert",
  Tabs: "Tabs",
  Input: "Input",
};

export function isPublicFile(rel) {
  if (/\.test\.tsx?$/.test(rel)) return false;
  if (EXEMPT_PREFIXES.some((p) => rel.startsWith(p))) return false;
  return (
    PUBLIC_FILES.has(rel) || PUBLIC_PREFIXES.some((p) => rel.startsWith(p))
  );
}

/** Files where only the older Button is barred: every non-admin file that is not a test. */
export function isButtonOnlyFile(rel) {
  if (/\.test\.tsx?$/.test(rel)) return false;
  return !ADMIN_PREFIXES.some((p) => rel.startsWith(p));
}

/**
 * The older elements a file imports, as a sorted list of element names ("Button", ...). Public
 * files may use none of them; other non-admin files may not use the older Button.
 * @param {string} rel path relative to apps/web/src
 * @param {string} text file contents
 */
export function olderElementsImported(rel, text) {
  const wholeKit = isPublicFile(rel);
  if (!wholeKit && !isButtonOnlyFile(rel)) return [];
  const found = new Set();
  for (const match of text.matchAll(
    /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g,
  )) {
    const [, names, from] = match;
    if (from in MODULE_PATHS) {
      const element = MODULE_PATHS[from];
      const imported = names.split(",").map(
        (n) =>
          n
            .trim()
            .replace(/^type\s+/, "")
            .split(/\s+as\s+/)[0],
      );
      if (
        WHOLE_MODULE_ELEMENTS.has(from) ||
        imported.some((n) => n.startsWith(element) || n === "buttonVariants")
      )
        found.add(element);
    } else if (from === "@auction/ui") {
      for (const n of names.split(",").map(
        (x) =>
          x
            .trim()
            .replace(/^type\s+/, "")
            .split(/\s+as\s+/)[0],
      )) {
        if (n in ROOT_NAMES) found.add(ROOT_NAMES[n]);
        if (n === "buttonVariants") found.add("Button");
      }
    }
  }
  return [...found]
    .filter((element) => wholeKit || element === "Button")
    .sort();
}
