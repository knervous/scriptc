// @window 300x200
// A CSS animation does not run on an element with display: none, as browsers have it (CSS Animations 1: display none
// ends the element's animations; showing it again starts them afresh): #hidden starts hidden with an infinite animation,
// and #shown runs one, then is hidden two frames in. Neither has an animation then, so getAnimations() is empty. Blitz
// keeps ticking them (a document resolve, and a repaint where they paint, every frame for nothing), and the host's
// getAnimations throws NotSupportedError while Stylo runs one.
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  document.body.appendChild(div);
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
  style.textContent = "@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }";
  document.head.appendChild(style);
  const hidden = box("hidden", "width:20px;height:20px;background:red;display:none;animation:spin 1s linear infinite");
  const shown = box("shown", "width:20px;height:20px;background:blue;animation:spin 1s linear infinite");
  for (let i = 0; i < 2; i++) await frame();
  shown.style.display = "none";
  for (let i = 0; i < 3; i++) await frame();
  console.log("hidden from the start:", count(hidden));
  console.log("hidden later:", count(shown));
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
