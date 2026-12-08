// @window 400x300
// display: none on an element ends the CSS animations of its descendants too (CSS Animations: "setting display to none
// will terminate any running animation applied to the element and its descendants"), as a browser does: while
// #parent is hidden, its child's getAnimations answers none. (Merged from the validator's pin of the same name; the
// layers branch's own animation-display-none-descendant, fixed in blitz-dom stylo.rs, kept that name. A running
// animation makes the host's getAnimations throw.)
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.body.style.margin = "0";
  const style = document.createElement("style");
  style.textContent = "@keyframes across { from { transform: translate(0px, 0px); } to { transform: translate(200px, 0px); } }";
  document.head.appendChild(style);
  const parent = document.createElement("div");
  parent.id = "parent";
  const child = document.createElement("div");
  child.id = "child";
  child.style.cssText = "width:60px;height:40px;background:rgb(200,30,30);animation:across 1000000s linear -500000s";
  parent.appendChild(child);
  document.body.appendChild(parent);
  for (let i = 0; i < 3; i++) await frame();
  parent.style.display = "none";
  for (let i = 0; i < 2; i++) await frame();
  let hidden = "";
  try {
    hidden = String(child.getAnimations().length);
  } catch (e) {
    hidden = `threw ${(e as Error).name}`;
  }
  console.log(`child while hidden ${hidden}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
