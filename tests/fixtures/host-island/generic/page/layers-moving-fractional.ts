// @window 400x300
// A layer moving by fractional translations, captured mid-move: #box (will-change: transform, blue, with a red stripe)
// slides 0.37px a frame for 20 frames, then is translated to 13.37px and the window closes in the same task, so the
// capture is the frame of that move, before the layer holds still. With layers on the move is drawn snapped to whole
// device pixels (sharp, at most half a pixel off) and painted exactly once it holds; in place the document paints it at
// the fraction. The probes keep to the box's inside; the harness expects the layered capture to differ at its edges
// and nowhere else (LAYERED_DIFFERENCES: inside the region below, beside an edge). The page is rgb(230,230,230); the
// box is at 40..140 x 40..100 before its translation, at 53.37..153.37 when captured.
//
// @layers-differ 50,36,108,68 the moving box, a few pixels around it
// @pixel 100,70 20,60,220,255 inside the box
// @pixel 300,200 230,230,230,255 the page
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
  document.body.style.cssText = "margin:0;height:300px;background:rgb(230,230,230)";
  const b = box(document.body, "box", "position:absolute;left:40px;top:40px;width:100px;height:60px;background:rgb(20,60,220);will-change:transform;transform:translateX(0px)");
  box(b, "stripe", "position:absolute;left:10px;top:0px;width:3px;height:60px;background:rgb(200,30,30)");
  for (let i = 1; i <= 20; i++) {
    b.style.transform = `translateX(${(i * 0.37).toFixed(2)}px)`;
    await frame();
  }
  b.style.transform = "translateX(13.37px)";
  console.log("moved");
  window.close();
}

main().catch((e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
