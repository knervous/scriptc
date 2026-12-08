// @window 400x300
// display: none cancels an element's running CSS transitions (CSS Transitions: an element that stops being rendered has
// its transitions canceled), so shown again it stands at its style's value, as a browser shows it. #slider's transition
// of transform (1,000,000 s, linear, started 500,000 s in) holds it halfway from 0 to 200px; three frames in it is
// hidden, two frames later shown again: canceled, it stands at 200px (220..320 x 40..100). A transition that ran on
// while hidden shows it halfway (120..220). getAnimations, while it is hidden, answers none. The page is
// rgb(230,230,230).
//
// @pixel 270,70 200,30,30,255 the slider at its end value
// @pixel 170,70 230,230,230,255 the page at its halfway place
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const slider = document.createElement("div");
  slider.id = "slider";
  slider.style.cssText = "position:absolute;left:20px;top:40px;width:100px;height:60px;background:rgb(200,30,30);transition:transform 1000000s linear -500000s";
  document.body.appendChild(slider);
  for (let i = 0; i < 3; i++) await frame();
  slider.style.transform = "translate(200px, 0px)";
  for (let i = 0; i < 3; i++) await frame();
  slider.style.display = "none";
  await frame();
  let hidden = "";
  try {
    hidden = String(slider.getAnimations().length);
  } catch (e) {
    hidden = `threw ${(e as Error).name}`;
  }
  console.log(`hidden ${hidden}`);
  await frame();
  slider.style.display = "block";
  for (let i = 0; i < 3; i++) await frame();
  console.log("shown");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
