// @window 400x300
// @inject click:270,70@60;click:70,70@62;click:270,190@64
// Compositor-layer guard: a transform-only change still moves the hit target. #target (will-change: transform) is
// translated 200px right by its inline style, and #classed (will-change: transform) by a class whose rule translates
// it; nothing else about them changes, so a layer would only be moved by the compositor. elementFromPoint right after
// the change (in the same task) and injected clicks later must find them where they are drawn. The page is
// rgb(230,230,230); #target ends at 220..320 x 40..100, #classed at 220..320 x 160..220.
//
// @pixel 270,70 200,30,30,255 #target moved
// @pixel 70,70 230,230,230,255 where #target was
// @pixel 270,190 0,160,0,255 #classed moved
// @pixel 70,190 230,230,230,255 where #classed was
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  document.body.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const style = document.createElement("style");
  style.textContent = ".moved { transform: translate(200px, 0px); }";
  document.head.appendChild(style);
  const target = box("target", "position:absolute;left:20px;top:40px;width:100px;height:60px;background:rgb(200,30,30);will-change:transform");
  const classed = box("classed", "position:absolute;left:20px;top:160px;width:100px;height:60px;background:rgb(0,160,0);will-change:transform");
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    // An element by its id; the page (the root or the body: the host targets the body where a browser targets the
    // root, under a body of no height) by that word.
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 3; i++) await frame();
  console.log(`before ${hit(70, 70)} ${hit(270, 70)}`);
  target.style.transform = "translate(200px, 0px)";
  classed.className = "moved";
  console.log(`same task ${hit(270, 70)} ${hit(70, 70)} ${hit(270, 190)} ${hit(70, 190)}`);
  for (let i = 0; i < 3; i++) await frame();
  console.log(`after frames ${hit(270, 70)} ${hit(70, 70)} ${hit(270, 190)} ${hit(70, 190)}`);
  for (let i = 0; i < 80; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
