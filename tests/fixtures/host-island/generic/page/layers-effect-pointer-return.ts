// @window 400x300
// @inject move:110,90@40;move:110,250@50
// Layer effects: the pointer's light eases in over a layer and back out when the pointer leaves. #visited and #control
// are the same relief (`relief(...)`, its light the pointer's: a fixed light from the top left while it is away) over a
// shaded disc and a word. The pointer goes over #visited (frame 40) and away below both (frame 50); 150 frames later
// #visited looks as #control, which the pointer never reached. The page is rgb(230,230,230); #visited is at
// 40..180 x 40..140, #control at 220..360.
//
// @pixel 20,280 230,230,230,255 the page
// @layers-differ 40,40,140,100 #visited
// @layers-differ 220,40,140,100 #control
// @layers-change 220,40,140,100 the relief drawn
// @layers-same 40,40,140,100 220,40 #visited back to #control's look
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  div.textContent = "Relief";
  document.body.appendChild(div);
  return div;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const cell = "position:absolute;width:140px;height:100px;isolation:isolate;font:bold 28px sans-serif;color:rgb(250,220,140);text-align:center;line-height:100px;background:radial-gradient(circle at 50% 50%, rgb(200,200,210) 0 30%, rgb(60,60,80) 60%);--layer-effect:relief(1, pointer, rgb(255 255 255), 0.4)";
  box("visited", `${cell};left:40px;top:40px`);
  box("control", `${cell};left:220px;top:40px`);
  for (let i = 0; i < 200; i++) await frame();
  console.log("away");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
