"use client";

import type { LotTelephoneDialogProps } from "@/components/lot-page/in-room/lot-telephone-dialog";
import dynamic from "next/dynamic";

/** Not part of the lot page's first load: nobody sees it until they press "Book a telephone line". */
export const LazyLotTelephoneDialog = dynamic<LotTelephoneDialogProps>(
  () =>
    import("@/components/lot-page/in-room/lot-telephone-dialog").then(
      (module) => module.LotTelephoneDialog,
    ),
  { ssr: false },
);
