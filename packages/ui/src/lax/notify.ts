import { toast } from "sonner";
import { createNotify } from "./notify-core.js";

/**
 * `createNotify` bound to the toast library loaded with the page, for the products that mount a
 * `Toaster` up front (the staff tools, lax account, lax shop, lax art). lax bid loads the library
 * when the first toast is raised and builds its own with `createNotify`. The copy rule is in
 * `createNotify`.
 */
export const notify = createNotify({
  run: (action) => action(toast),
  runIfRaised: (action) => action(toast),
});
