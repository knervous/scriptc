// @window 400x300
// @inject move:75,205@30;move:200,205@36;click:75,65@60;click:17,65@62;click:200,65@64;click:200,113@66;click:325,65@68;click:383,65@70;click:75,205@72;click:75,157@74;click:200,205@76;click:258,205@78;click:325,205@80;click:325,253@82
// Layer effects never change what a hit or a click finds: a liquid bar (its fill a child), a shockwave fired with a
// long life, a looping rune, a relief and a foil lit from the pointer (moved over them first), and a roused theme. Each
// is probed at its centre, just inside its edge (where a displacement, a trace or a band draws) and 3px outside it
// (the page: an effect never widens its element). Each cell is 110x90: liquid at 20..130 x 20..110 (its fill 40%,
// 20..64), shockwave at 145..255, rune at 270..380; relief, foil and theme below them at y 160..250. The page is
// rgb(230,230,230).
//
// @pixel 200,135 230,230,230,255 the page between the rows
// @layers-differ 14,14,122,102 liquid
// @layers-differ 139,14,122,102 shockwave
// @layers-differ 264,14,122,102 rune
// @layers-differ 14,154,122,102 relief
// @layers-differ 139,154,122,102 foil
// @layers-differ 264,154,122,102 theme
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, left: number, top: number, css: string, parent: HTMLElement = document.body): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:110px;height:90px;isolation:isolate;${css}`;
  parent.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const art = "background:linear-gradient(135deg,rgb(220,200,120),rgb(60,40,120));color:white;font:14px sans-serif";
  const liquid = box("liquid", 20, 20, "background:rgb(40,40,40);--layer-effect:liquid();--layer-effect-value:fill 0.4");
  const fill = document.createElement("div");
  fill.id = "fill";
  fill.style.cssText = "position:absolute;left:0;top:0;width:40%;height:100%;background:rgb(200,30,30)";
  liquid.appendChild(fill);
  box("shock", 145, 20, `${art};--layer-effect:shockwave(10px, 30px, 60px, 10s);--layer-effect-trigger:hit 50% 50% 1`);
  box("rune", 270, 20, `${art};border-radius:14px;--layer-effect:rune(rgb(255 220 120), 3px, 1s, 3px, loop 1.3s)`);
  box("relief", 20, 160, `${art};--layer-effect:relief(1, pointer)`).textContent = "relief";
  box("foil", 145, 160, `${art};--layer-effect:foil(4)`).textContent = "foil";
  box("theme", 270, 160, `${art};border-radius:14px;--layer-effect:theme(smoke, 12px);--layer-effect-value:level 1`).textContent = "theme";
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 50; i++) await frame();
  console.log(`liquid ${hit(30, 65)} ${hit(75, 65)} ${hit(128, 65)} ${hit(17, 65)}`);
  console.log(`shockwave ${hit(200, 65)} ${hit(147, 22)} ${hit(200, 113)}`);
  console.log(`rune ${hit(325, 65)} ${hit(272, 65)} ${hit(383, 65)}`);
  console.log(`relief ${hit(75, 205)} ${hit(22, 248)} ${hit(75, 157)}`);
  console.log(`foil ${hit(200, 205)} ${hit(253, 248)} ${hit(258, 205)}`);
  console.log(`theme ${hit(325, 205)} ${hit(325, 162)} ${hit(325, 253)}`);
  for (let i = 0; i < 60; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
