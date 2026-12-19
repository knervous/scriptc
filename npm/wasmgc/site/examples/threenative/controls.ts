// What both builds' page code shares: the stage's canvas, the orbiter count picker and the credit on the stage.
// Page code, not the scene: it is the same JavaScript in both builds.

export const COUNTS = [500, 2000, 5000] as const;
export const ENGINE_URL = "https://github.com/ThreeNativeHQ/threenative-engine";

/** The orbiter count the page asks for (`?count=`), 2,000 by default. */
export function orbiterCount(): number {
  const asked = Number(new URLSearchParams(location.search).get("count"));
  return (COUNTS as readonly number[]).includes(asked) ? asked : 2000;
}

/** A time to hold the scene at (`?t=<ms>`), for comparing the builds' pictures; null runs the clock. */
export function heldTime(): number | null {
  const asked = new URLSearchParams(location.search).get("t");
  return asked === null || !Number.isFinite(Number(asked)) ? null : Number(asked);
}

/** The clear colour: three.js's `setClearColor(0x05070d)`, as linear RGB. */
export const CLEAR = [0x05, 0x07, 0x0d].map((byte) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}) as [number, number, number];

/** Per-frame timings for the page's stats panel (src/shell.ts). */
export function report(kind: "update" | "render", ms: number): void {
  (globalThis as unknown as { __scriptwReport?: (kind: string, ms: number) => void }).__scriptwReport?.(kind, ms);
}

/** The stage: the canvas the engine draws into, the count picker and the engine's credit. */
export function mountStage(canvas: HTMLCanvasElement): { width: number; height: number } {
  const app = document.getElementById("app")!;
  app.classList.add("tn-stage");
  canvas.classList.add("tn-canvas");
  const count = orbiterCount();
  const picker = document.createElement("div");
  picker.className = "tn-panel";
  picker.innerHTML = `<span>orbiters</span>${COUNTS.map((n) =>
    `<a href="?count=${n}"${n === count ? ' aria-current="true"' : ""} data-op="count-${n}">${n.toLocaleString("en-US")}</a>`).join("")}`;
  const credit = document.createElement("a");
  credit.className = "tn-credit";
  credit.href = ENGINE_URL;
  credit.target = "_blank";
  credit.rel = "noopener";
  credit.textContent = "Rendered by the ThreeNative engine";
  app.append(canvas, picker, credit);
  // The links keep the build the page runs.
  const mode = new URLSearchParams(location.search).get("mode");
  if (mode) for (const a of picker.querySelectorAll("a")) a.href += `&mode=${mode}`;
  // The canvas is 16:9 across the stage (site.css); it draws at the screen's pixel ratio, at most 2.
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  canvas.width = width;
  canvas.height = height;
  return { width, height };
}
