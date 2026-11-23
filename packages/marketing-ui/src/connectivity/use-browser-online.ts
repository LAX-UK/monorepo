"use client";

import { useEffect, useState } from "react";
import { getBrowserConnectivityPort } from "./browser-connectivity.client.js";

/**
 * True unless the product's own server cannot be reached. The browser's offline signal only starts
 * a check against `probePath` (a same-origin health route that needs no session); this turns false
 * only once that check fails. Starts true, so the server and the first client render agree.
 */
export function useBrowserOnline(probePath: string): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const port = getBrowserConnectivityPort(probePath);
    setOnline(port.isOnline());
    return port.subscribe(setOnline);
  }, [probePath]);

  return online;
}
