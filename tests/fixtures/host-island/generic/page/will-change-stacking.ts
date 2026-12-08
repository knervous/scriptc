// @window 300x200
// `will-change: transform` makes a stacking context, as a transform would (CSS Will Change 1: a property that would
// create one, named in will-change, creates one). #a (position: relative, no z-index, will-change: transform) holds #c
// (z-index 5); #b (z-index 1) comes after #a and overlaps #c. #c stacks inside #a's context, which paints at #a's
// place (z-index auto) under #b: where they overlap a browser shows #b's green. Lifted out to the root's context by
// its z-index, #c is red there. The page is rgb(230,230,230); #a is at 20..120, #c at 70..150, #b at 90..170 (x and y).
//
// @pixel 120,120 0,160,0,255 #b over #c, which stacks inside #a
// @pixel 80,80 200,0,0,255 #c alone
// @pixel 160,160 0,160,0,255 #b alone
// @pixel 40,40 0,0,200,255 #a alone
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.cssText = "margin:0;height:200px;background:rgb(230,230,230)";
  const a = box(document.body, "a", "position:relative;left:20px;top:20px;width:100px;height:100px;background:rgb(0,0,200);will-change:transform");
  box(a, "c", "position:absolute;z-index:5;left:50px;top:50px;width:80px;height:80px;background:rgb(200,0,0)");
  box(document.body, "b", "position:absolute;z-index:1;left:90px;top:90px;width:80px;height:80px;background:rgb(0,160,0)");
  for (let i = 0; i < 3; i++) await frame();
  console.log("top at 120,120:", document.elementFromPoint(120, 120)?.id);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
