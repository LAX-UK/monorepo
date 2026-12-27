import {
  HOSTED_THEME_HINT_STORAGE_KEY,
  HOSTED_THEME_STORAGE_KEY,
  type HostedTheme,
  SHARED_THEME_KEY,
  chooseHostedTheme,
  cookieValue,
  otherTheme,
  themeHintFromSearch,
  themeToggleState,
} from "./theme.js";

/**
 * Loaded without `defer` in the head, so the theme class is set before the first paint. The toggle
 * is wired once the document has parsed. Storage can be blocked; the system setting then applies.
 */
function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readTabHint(): string | null {
  try {
    return sessionStorage.getItem(HOSTED_THEME_HINT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function keepTabHint(theme: HostedTheme): void {
  try {
    sessionStorage.setItem(HOSTED_THEME_HINT_STORAGE_KEY, theme);
  } catch {
    /* The hint still applies to this page view. */
  }
}

/** The product's hint on this address wins, and is kept so the next sign-in step agrees. */
function readHint(): string | null {
  const fromAddress = themeHintFromSearch(window.location.search);
  if (fromAddress) {
    keepTabHint(fromAddress);
    return fromAddress;
  }
  return readTabHint();
}

function apply(theme: HostedTheme): void {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
}

function current(): HostedTheme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

apply(
  chooseHostedTheme({
    hint: readHint(),
    saved: readLocal(HOSTED_THEME_STORAGE_KEY),
    shared: cookieValue(document.cookie, SHARED_THEME_KEY) ?? readLocal(SHARED_THEME_KEY),
    systemPrefersDark: window.matchMedia("(prefers-color-scheme: dark)").matches,
  }),
);

function bindToggles(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")) {
    const labels = {
      toDark: button.dataset.labelDark ?? "Switch to dark theme",
      toLight: button.dataset.labelLight ?? "Switch to light theme",
    };
    const sync = () => {
      const state = themeToggleState(current(), labels);
      button.setAttribute("aria-label", state.label);
      button.setAttribute("aria-pressed", state.pressed);
    };
    sync();
    button.hidden = false;
    button.addEventListener("click", () => {
      const next = otherTheme(current());
      apply(next);
      keepTabHint(next);
      try {
        localStorage.setItem(HOSTED_THEME_STORAGE_KEY, next);
      } catch {
        /* The choice still applies for this page view. */
      }
      sync();
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bindToggles, { once: true });
} else {
  bindToggles();
}
