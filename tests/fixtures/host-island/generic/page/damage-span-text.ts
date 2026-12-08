// @window 400x300
// A span's text change inside a block repaints the span's old and new place, as a browser repaints it. #box (a block,
// 300px wide, its own font 12px) holds a span (20px, black on a black background) of twelve M's at about 40..290 x
// 40..70; three frames in its text becomes one M: the background past the first M must show the box's white again.
// An inline span has no box of its own in the layout, so damage taken from its rect misses where its text was. The
// page is rgb(230,230,230); the box is white at 40..340 x 40..100.
//
// @pixel 200,55 255,255,255,255 where the long span's background was, inside the box
// @pixel 50,55 0,0,0,255 the one M left
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:40px;top:40px;width:300px;height:60px;background:white;font:12px sans-serif";
  const span = document.createElement("span");
  span.id = "s";
  span.style.cssText = "font:20px/30px sans-serif;background:black;color:black";
  span.textContent = "MMMMMMMMMMMM";
  box.appendChild(span);
  document.body.appendChild(box);
  for (let i = 0; i < 3; i++) await frame();
  span.textContent = "M";
  for (let i = 0; i < 4; i++) await frame();
  console.log(`text ${span.textContent}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
