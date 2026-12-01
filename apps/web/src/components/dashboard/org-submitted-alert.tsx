import { Notice } from "@auction/ui/lax/notice";
("use client");

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

function OrgSubmittedAlertInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const stripped = useRef(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (stripped.current) return;
    if (searchParams.get("org_submitted") !== "1") return;
    stripped.current = true;
    setVisible(true);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("org_submitted");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  if (!visible) return null;

  return (
    <Notice tone="success" aria-live="polite" className="mb-6" title="Organisation submitted">
      Your organisation is being reviewed. Check back here for status updates.
    </Notice>
  );
}

/** Shown after org onboarding submission; captures query param then strips URL while keeping the alert visible. */
export function OrgSubmittedAlert() {
  return (
    <Suspense fallback={null}>
      <OrgSubmittedAlertInner />
    </Suspense>
  );
}
