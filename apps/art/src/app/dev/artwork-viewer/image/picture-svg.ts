export type PictureSpec = { w: number; h: number; hue: number; label: string };

const MIN = 64;
const MAX = 6000;

function clampInt(value: string | null, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function parsePictureSpec(query: URLSearchParams): PictureSpec {
  return {
    w: clampInt(query.get("w"), 1200, MIN, MAX),
    h: clampInt(query.get("h"), 800, MIN, MAX),
    hue: clampInt(query.get("hue"), 210, 0, 360),
    // The label is drawn as text, so keep it to plain letters and digits.
    label: (query.get("label") ?? "").replace(/[^A-Za-z0-9 ]/g, "").slice(0, 24),
  };
}

/**
 * A picture with fine detail at every scale (a grid, ruled lines and small numbered marks), so a
 * zoom that really sharpens can be told from one that only stretches. Its width and height are
 * its own pixels.
 */
export function pictureSvg({ w, h, hue, label }: PictureSpec): string {
  const step = Math.round(Math.min(w, h) / 10);
  const marks: string[] = [];
  for (let x = step; x < w; x += step) {
    for (let y = step; y < h; y += step) {
      marks.push(
        `<text x="${x + 4}" y="${y + Math.round(step * 0.3)}" font-size="${Math.max(8, Math.round(step / 6))}">${Math.round(x / step)}.${Math.round(y / step)}</text>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="hsl(${hue} 55% 62%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 60% 36%)"/>
</linearGradient>
<pattern id="p" width="${step}" height="${step}" patternUnits="userSpaceOnUse">
<path d="M ${step} 0 L 0 0 0 ${step}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="${Math.max(1, Math.round(step / 80))}"/>
</pattern></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>
<rect width="${w}" height="${h}" fill="url(#p)"/>
<g fill="rgba(255,255,255,0.8)" font-family="Outfit, sans-serif">${marks.join("")}</g>
<text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="middle" fill="#fff" font-family="Montserrat, sans-serif" font-weight="600" font-size="${Math.round(Math.min(w, h) / 5)}">${label}</text>
</svg>`;
}
