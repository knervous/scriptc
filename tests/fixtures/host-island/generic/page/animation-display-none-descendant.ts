// @window 400x300
// A CSS animation does not run inside a display: none element either, and starts again when it shows, as browsers have
// it (CSS Animations 1: display none ends the animations of the element and its descendants). #a's child runs an
// animation while #a is hidden from the start; #b's child runs one, then #b is hidden two frames in; neither child has
// an animation then, so getAnimations() is empty. Then #b shows again and its child's animation starts afresh: it holds
// the child 100px right. Blitz keeps both running (the host's getAnimations throws NotSupportedError while Stylo runs
// one). The page is rgb(230,230,230); #b's child is at 20..80 x 100..140 in its own place, 120..180 animated.
//
// @pixel 150,120 0,160,0,255 #b's child, animated again after #b shows
// @pixel 50,120 230,230,230,255 the page at #b's child's own place
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}
function count(el: HTMLElement): string {
  try {
    return String(el.getAnimations().length);
  } catch (e) {
    return `threw ${(e as Error).name}`;
  }
}

async function main(): Promise<void> {
  const style = document.createElement("style");
  style.textContent = "@keyframes hold { from { transform: translate(100px, 0px); } to { transform: translate(100px, 0px); } }"
    + " .held { animation: hold 1000s linear infinite; }";
  document.head.appendChild(style);
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.cssText = "margin:0;height:300px;background:rgb(230,230,230)";
  const a = box(document.body, "a", "display:none");
  const aChild = box(a, "a-child", "position:absolute;left:20px;top:20px;width:60px;height:40px;background:rgb(200,30,30)");
  aChild.className = "held";
  const b = box(document.body, "b", "");
  const bChild = box(b, "b-child", "position:absolute;left:20px;top:100px;width:60px;height:40px;background:rgb(0,160,0)");
  bChild.className = "held";
  for (let i = 0; i < 2; i++) await frame();
  b.style.display = "none";
  for (let i = 0; i < 3; i++) await frame();
  console.log("inside hidden from the start:", count(aChild));
  console.log("inside hidden later:", count(bChild));
  b.style.display = "";
  for (let i = 0; i < 3; i++) await frame();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
