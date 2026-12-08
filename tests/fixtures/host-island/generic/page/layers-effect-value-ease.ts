// @window 400x300
// Layer effects: a value (`--layer-effect-value`) eases toward its new number rather than jumping. #bar is a liquid bar
// (`liquid(...)`: the effect shows its fill at the eased value `fill`): its plain fill is at 25% and its value 0.25;
// thirty frames in the page sets the fill to 75% and the value to `fill 0.75` with a time constant of 1,000,000 s, so the
// eased level has barely moved by the capture, five frames later: with layers on the bar shows its fill to about a
// quarter and the track past it (the plain document, with layers off, shows the fill at 75%). The page is
// rgb(230,230,230); the bar is at 40..340 x 60..90, its track rgb(40,40,40), its fill red.
//
// @pixel 20,280 230,230,230,255 the page
// @pixel-layers 70,75 200,30,30,255 the fill short of the eased level
// @pixel-layers 190,75 40,40,40,255 the track past the eased level (the plain fill reaches 75% there)
// @layers-differ 36,52,308,46 the bar
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const bar = document.createElement("div");
  bar.id = "bar";
  bar.style.cssText = "position:absolute;left:40px;top:60px;width:300px;height:30px;background:rgb(40,40,40);isolation:isolate;--layer-effect:liquid(rgb(255 255 255 / 0), 0px, rgb(255 255 255 / 0), 0s, right);--layer-effect-value:fill 0.25";
  const fill = document.createElement("div");
  fill.id = "fill";
  fill.style.cssText = "width:25%;height:100%;background:rgb(200,30,30)";
  bar.appendChild(fill);
  document.body.appendChild(bar);
  for (let i = 0; i < 30; i++) await frame();
  fill.style.width = "75%";
  bar.style.setProperty("--layer-effect-value", "fill 0.75 1000000s");
  for (let i = 0; i < 5; i++) await frame();
  console.log("set");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
