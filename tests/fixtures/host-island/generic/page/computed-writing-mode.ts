// getComputedStyle's direction, writing mode and zoom of an element and its ancestors, as a browser reports them by
// default (a page that places a canvas over its elements reads all three on every ancestor). The host left writing-mode empty.
const box = document.createElement("div");
document.body.appendChild(box);
for (const el of [box, document.body, document.documentElement]) {
  const s = getComputedStyle(el);
  console.log(el.tagName, s.direction, s.writingMode, s.getPropertyValue("writing-mode"), s.zoom);
}
window.close();
