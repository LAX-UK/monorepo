"use client";

import type { EnquiryPath } from "@/lib/private-sales/enquiry-values";
import { useState } from "react";
import { EnquiryCard } from "./enquiry-card";

/**
 * The enquiry form, started over when the sender chooses to send another. A work named in the
 * address starts the first form only; the next one is blank.
 */
export function EnquiryHost({
  initialPath,
  initialAbout = "",
}: {
  initialPath: EnquiryPath;
  initialAbout?: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [path, setPath] = useState(initialPath);
  return (
    <EnquiryCard
      key={attempt}
      initialPath={path}
      initialLookingFor={attempt === 0 ? initialAbout : ""}
      onAnother={(last) => {
        setPath(last);
        setAttempt((count) => count + 1);
      }}
    />
  );
}
