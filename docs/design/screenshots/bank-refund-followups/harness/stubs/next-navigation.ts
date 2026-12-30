/** `next/navigation` for the harness: the address bar is the harness page's own, and nothing navigates. */
export function useRouter() {
  return {
    push: () => undefined,
    replace: () => undefined,
    refresh: () => undefined,
    back: () => undefined,
    forward: () => undefined,
    prefetch: () => undefined,
  };
}
export function usePathname() {
  return "/admin/finance/bank-refunds";
}
export function useSearchParams() {
  return new URLSearchParams(window.location.search);
}
export function redirect(): never {
  throw new Error("redirect is not available in the harness");
}
export function notFound(): never {
  throw new Error("notFound is not available in the harness");
}
