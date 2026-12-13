"use client";

import dynamic from "next/dynamic";

/**
 * The kit sheet is large and only this page draws it, so it loads after the page is up and is not
 * part of any other route's JavaScript.
 */
export const StaffKitSheet = dynamic(() =>
  import("@auction/staff-ui/kit").then((m) => m.StaffKitSheet),
);
