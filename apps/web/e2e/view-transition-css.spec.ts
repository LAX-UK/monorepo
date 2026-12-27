import { readFileSync } from "node:fs";
import path from "node:path";
import { type Page, expect, test } from "@playwright/test";
import ts from "typescript";

/**
 * The view transition CSS (`packages/marketing-ui/src/marketing-header.css`) checked in Chromium on
 * its own, with the real LAX motion tokens: no app or server is needed. The helpers never start a
 * transition under reduced motion, so the CSS backstop is only reachable here, where the test
 * starts one directly and reads what the browser animates. The theme toggle cases run the shared
 * `revealThemeFromToggle` that lax bid, lax shop and lax art all call, against each app's own
 * motion aliases.
 *
 * Run: `pnpm --filter @auction/web exec playwright test e2e/view-transition-css.spec.ts`
 * (also part of `test:e2e:motion`).
 */

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(repoRoot, file), "utf8");

/** Every product that imports `marketing-header.css` and switches theme with the shared wipe. */
const APP_STYLES = {
  "lax bid": "apps/web/src/app/globals.css",
  "lax shop": "apps/shop/src/app/base.css",
  "lax art": "apps/art/src/app/base.css",
} as const;
type App = keyof typeof APP_STYLES;

/** The two app-level motion aliases the theme wipe reads, copied from the app's own stylesheet. */
function appMotionAliases(app: App): string {
  const styles = read(APP_STYLES[app]);
  const lines = ["--motion-duration-xl", "--motion-ease-emphasize"].map((name) => {
    const match = styles.match(new RegExp(`${name}:\\s*([^;]+);`));
    if (!match) throw new Error(`${name} is not defined in ${APP_STYLES[app]}`);
    return `${name}: ${match[1]};`;
  });
  return `:root { ${lines.join(" ")} }`;
}

const cssFor = (app: App) =>
  [
    read("packages/branding/public/lax-system.css"),
    appMotionAliases(app),
    read("packages/marketing-ui/src/marketing-header.css"),
  ].join("\n");
const css = cssFor("lax bid");

/** The shared theme switch every product's toggle calls, as plain browser JS. */
function themeHelperScript(): string {
  const source = read("packages/marketing-ui/src/motion/theme-view-transition.ts");
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  return `${js.replace(/^export /gm, "")}\nwindow.revealThemeFromToggle = revealThemeFromToggle;`;
}

type Outcome = {
  animations: { pseudo: string; name: string; duration: number }[];
  elapsedMs: number;
};

/**
 * `theme` and `viewer` mark their kind on `<html>`. `page` and `morph` are the page change, which
 * React starts unmarked: it names the boundaries it animates and gives them the class the CSS
 * keys on (`lax-page` for the content, `lax-morph` for a lot's picture), as set here.
 */
type Kind = "theme" | "viewer" | "page" | "morph";

/** The boundary a page change names, as React does: the page that leaves and the one that arrives. */
const BOUNDARY: Record<
  "page" | "morph",
  { old: { name: string; className: string }; next: { name: string; className: string } }
> = {
  page: {
    old: { name: "page-old", className: "lax-page-out" },
    next: { name: "page-new", className: "lax-page-in" },
  },
  morph: {
    old: { name: "lot-image-1", className: "lax-morph" },
    next: { name: "lot-image-1", className: "lax-morph" },
  },
};

async function runTransition(
  page: Page,
  kind: Kind,
  reduceMotion?: "force-reduce" | "force-allow",
): Promise<Outcome> {
  await page.setContent(
    `<!doctype html><html><head><style>${css}</style></head><body><header>Header</header><main id="boundary"><section id="old" style="width:100px;height:60px">Page</section></main></body></html>`,
  );
  return page.evaluate(
    async ({ kind, reduceMotion, boundary }) => {
      const root = document.documentElement;
      if (reduceMotion) root.dataset.reduceMotion = reduceMotion;
      const host = document.getElementById("boundary") as HTMLElement;
      const leaving = document.getElementById("old") as HTMLElement;
      if (boundary) {
        leaving.style.viewTransitionName = boundary.old.name;
        leaving.style.viewTransitionClass = boundary.old.className;
      }
      // Marked inside the update, as the app does.
      const transition = document.startViewTransition(() => {
        if (kind === "theme" || kind === "viewer") root.dataset.viewTransition = kind;
        if (boundary) {
          const arriving = document.createElement("section");
          arriving.style.cssText = `width:200px;height:60px;view-transition-name:${boundary.next.name};view-transition-class:${boundary.next.className}`;
          arriving.textContent = "New page";
          // A shared name is held by one element at a time, so the leaving one goes first.
          leaving.remove();
          host.append(arriving);
        }
        if (kind === "theme") {
          root.style.setProperty("--theme-toggle-at", "40px 30px");
          root.style.setProperty("--theme-toggle-radius", "1000px");
        }
        root.classList.toggle("dark");
      });
      await transition.ready;
      // From the first transition frame to the end: the animation phase the CSS controls (the
      // snapshot before it depends on machine load, not on the CSS).
      const readyAt = performance.now();
      const animations = document
        .getAnimations()
        .map((a) => ({
          pseudo: (a.effect as KeyframeEffect | null)?.pseudoElement ?? "",
          name: (a as CSSAnimation).animationName ?? "",
          duration: Number(a.effect?.getTiming().duration ?? 0),
        }))
        .filter((a) => a.pseudo.startsWith("::view-transition"));
      await transition.finished;
      return { animations, elapsedMs: performance.now() - readyAt };
    },
    {
      kind,
      reduceMotion,
      boundary: kind === "page" || kind === "morph" ? BOUNDARY[kind] : null,
    },
  );
}

type ToggleOutcome = Outcome & {
  /** `data-view-transition` and `--theme-toggle-at` while the transition runs, and after it. */
  during: { kind: string | null; at: string };
  after: { kind: string | null; style: string };
  /** The wipe's first clip-path keyframe, which carries the origin. */
  from: string;
};

/** Presses a toggle wired to the shared helper, as the Bid, Shop and lax art toggles are. */
async function pressThemeToggle(page: Page, app: App): Promise<ToggleOutcome> {
  await page.setContent(
    `<!doctype html><html><head><style>${cssFor(app)}</style></head><body>
      <button id="toggle" style="position:fixed;left:20px;top:10px;width:40px;height:40px">Theme</button>
      <main>Page</main></body></html>`,
  );
  await page.addScriptTag({ content: themeHelperScript() });
  return page.evaluate(async () => {
    const root = document.documentElement;
    const start = document.startViewTransition.bind(document);
    let transition: ViewTransition | undefined;
    document.startViewTransition = ((update: () => void) => {
      transition = start(update);
      return transition;
    }) as typeof document.startViewTransition;
    const button = document.getElementById("toggle") as HTMLButtonElement;
    const reveal = (
      window as unknown as {
        revealThemeFromToggle: (button: Element | null, apply: () => void) => void;
      }
    ).revealThemeFromToggle;
    button.addEventListener("click", () => reveal(button, () => root.classList.toggle("dark")));
    button.click();
    if (!transition) throw new Error("the toggle started no view transition");
    await transition.ready;
    const readyAt = performance.now();
    const during = {
      kind: root.getAttribute("data-view-transition"),
      at: root.style.getPropertyValue("--theme-toggle-at"),
    };
    const running = document
      .getAnimations()
      .filter((a) =>
        ((a.effect as KeyframeEffect | null)?.pseudoElement ?? "").startsWith("::view-transition"),
      );
    const wipe = running.find((a) => (a as CSSAnimation).animationName === "theme-reveal");
    const from = String(
      (wipe?.effect as KeyframeEffect | undefined)?.getKeyframes()[0]?.clipPath ?? "",
    );
    const animations = running.map((a) => ({
      pseudo: (a.effect as KeyframeEffect | null)?.pseudoElement ?? "",
      name: (a as CSSAnimation).animationName ?? "",
      duration: Number(a.effect?.getTiming().duration ?? 0),
    }));
    await transition.finished;
    const elapsedMs = performance.now() - readyAt;
    // Cleanup runs in the `finished` reaction; let it settle.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return {
      animations,
      elapsedMs,
      during,
      from,
      after: { kind: root.getAttribute("data-view-transition"), style: root.style.cssText },
    };
  });
}

test.describe("view transition CSS in the browser @optin", () => {
  test("the theme wipe plays at rest (the harness sees real animations)", async ({ page }) => {
    const outcome = await runTransition(page, "theme");
    expect(outcome.animations.map((a) => a.name)).toContain("theme-reveal");
    expect(outcome.elapsedMs).toBeGreaterThan(500);
  });

  test("a page change is one content cross-fade on the page tokens, and the page chrome stays", async ({
    page,
  }) => {
    const outcome = await runTransition(page, "page");
    const names = outcome.animations.map((a) => a.name);
    expect(names).not.toContain("theme-reveal");
    const timing = (pseudo: string) => outcome.animations.find((a) => a.pseudo === pseudo);
    // `--lax-motion-page-out` / `--lax-motion-page-in`.
    expect(timing("::view-transition-old(page-old)")).toMatchObject({
      name: "lax-page-out",
      duration: 140,
    });
    expect(timing("::view-transition-new(page-new)")).toMatchObject({
      name: "lax-page-in",
      duration: 200,
    });
    // The content groups do not move or resize on their own, and the rest of the page (the
    // header, the tab bar) does not cross-fade.
    expect(timing("::view-transition-group(page-old)")?.name ?? "").toBe("");
    expect(timing("::view-transition-group(page-new)")?.name ?? "").toBe("");
    expect(outcome.animations.filter((a) => a.pseudo.endsWith("(root)") && a.name !== "")).toEqual(
      [],
    );
  });

  test("a lot's picture grows into the lot page on the morph timing", async ({ page }) => {
    const outcome = await runTransition(page, "morph");
    expect(outcome.animations.map((a) => a.name)).not.toContain("theme-reveal");
    const picture = outcome.animations.filter((a) => a.pseudo.includes("(lot-image-1)"));
    expect(picture.length).toBeGreaterThan(0);
    // `--lax-motion-morph`
    expect(picture.every((a) => a.duration === 360)).toBe(true);
  });

  test("the in-app allow switch keeps the theme wipe under OS reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const outcome = await runTransition(page, "theme", "force-allow");
    expect(outcome.animations.map((a) => a.name)).toContain("theme-reveal");
  });

  test("the viewer opening runs the morph timing and never the wipe", async ({ page }) => {
    const outcome = await runTransition(page, "viewer");
    expect(outcome.animations.length).toBeGreaterThan(0);
    expect(outcome.animations.map((a) => a.name)).not.toContain("theme-reveal");
    // `--lax-motion-morph`, with the root cross-fade timed alongside the picture.
    expect(outcome.animations.every((a) => a.duration === 360)).toBe(true);
  });

  for (const app of Object.keys(APP_STYLES) as App[]) {
    test(`the ${app} theme toggle plays the circle wipe from the button`, async ({ page }) => {
      const outcome = await pressThemeToggle(page, app);
      const wipe = outcome.animations.find((a) => a.name === "theme-reveal");
      expect(wipe?.pseudo).toBe("::view-transition-new(root)");
      // `--motion-duration-xl`, the app's alias.
      expect(wipe?.duration).toBe(900);
      expect(outcome.elapsedMs).toBeGreaterThan(500);
      // Grown from the button's centre (20 + 40 / 2, 10 + 40 / 2), not the `100% 0` fallback.
      expect(outcome.during).toEqual({ kind: "theme", at: "40px 30px" });
      expect(outcome.from).toContain("at 40px 30px");
      expect(outcome.after).toEqual({ kind: null, style: "" });
    });

    test(`the ${app} theme toggle switches at once under reduced motion`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setContent(`<!doctype html><html><head><style>${cssFor(app)}</style></head>
        <body><button id="toggle">Theme</button></body></html>`);
      await page.addScriptTag({ content: themeHelperScript() });
      const result = await page.evaluate(() => {
        const root = document.documentElement;
        let started = false;
        const start = document.startViewTransition.bind(document);
        document.startViewTransition = ((update: () => void) => {
          started = true;
          return start(update);
        }) as typeof document.startViewTransition;
        const reveal = (
          window as unknown as {
            revealThemeFromToggle: (button: Element | null, apply: () => void) => void;
          }
        ).revealThemeFromToggle;
        reveal(document.getElementById("toggle"), () => root.classList.toggle("dark"));
        return { started, dark: root.classList.contains("dark") };
      });
      expect(result).toEqual({ started: false, dark: true });
    });
  }
});
