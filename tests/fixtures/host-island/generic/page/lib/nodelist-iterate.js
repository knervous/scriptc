// NodeLists and collections walked by for...of, spread and Array.from (nodelist-iterate.ts), as a page library does.
export function run() {
  const box = document.createElement("div");
  box.innerHTML = "<canvas></canvas><span>a</span><canvas></canvas>";
  document.body.appendChild(box);
  const tags = [];
  for (const el of box.querySelectorAll("canvas")) tags.push(el.tagName);
  return [
    `for-of ${tags.join(",")}`,
    `spread ${[...box.childNodes].map((n) => n.nodeName).join(",")}`,
    `from ${Array.from(box.getElementsByTagName("span")).length}`,
  ];
}
