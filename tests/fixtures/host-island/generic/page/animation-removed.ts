// @window 400x300
// An element whose CSS animation is removed (its class with the animation goes) is drawn and hit-tested at its own
// place again, as a browser shows it at once. The document keeps the animation's last value (a known difference,
// found by the compositor-layer guards: layers-remove-animating keeps its animation). #box runs an animation of
// transform that holds it 100px right; five frames in its class goes. The page is rgb(230,230,230); its own place is
// 20..120 x 40..100, the animated one 120..220.
//
// @pixel 70,70 0,160,0,255 #box in its own place
// @pixel 170,70 230,230,230,255 the page where #box was animated
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const style = document.createElement("style");
  style.textContent = "@keyframes hold { from { transform: translate(100px, 0px); } to { transform: translate(100px, 0px); } } .held { animation: hold 1000s linear infinite; }";
  document.head.appendChild(style);
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:20px;top:40px;width:100px;height:60px;background:rgb(0,160,0)";
  box.className = "held";
  document.body.appendChild(box);
  for (let i = 0; i < 5; i++) await frame();
  console.log(`animated ${hit(170, 70)}`);
  box.className = "";
  for (let i = 0; i < 5; i++) await frame();
  console.log(`removed ${hit(70, 70)} ${hit(170, 70)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
