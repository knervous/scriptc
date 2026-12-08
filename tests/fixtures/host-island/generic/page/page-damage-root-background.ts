// @window 400x300
// A repaint of part of the page keeps the root's background where only it shows. The page's content is absolutely
// positioned, so html and body have no height and the page's grey comes from the root's background, which a browser
// paints over the whole canvas. A small red box turns transparent three frames in: the frame after shows the grey
// where it was. The host's partial repaint leaves that region of the document transparent (the window's white shows
// through) unless an element's own background covers it (a body 300px tall: the paint-order fixtures).
//
// @pixel 305,255 230,230,230,255 where the box was
// @pixel 350,200 230,230,230,255 the page, never repainted
// @pixel 25,25 0,160,0,255 the green box
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(css: string): HTMLElement {
  const div = document.createElement("div");
  div.style.cssText = css;
  document.body.appendChild(div);
  return div;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.cssText = "margin:0;background:rgb(230,230,230)";
  box("position:absolute;left:20px;top:20px;width:120px;height:80px;background:rgb(0,160,0)");
  const red = box("position:absolute;left:300px;top:250px;width:10px;height:10px;background:rgb(255,0,0)");
  for (let i = 0; i < 3; i++) await frame();
  red.style.background = "transparent";
  for (let i = 0; i < 3; i++) await frame();
  console.log("repainted");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
