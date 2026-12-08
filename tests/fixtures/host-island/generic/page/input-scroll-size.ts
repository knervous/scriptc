// An empty text input and textarea given an explicit width, in a box just wide enough for them: each reports its
// scroll size as its client size, and the box's own scroll size is its client size (nothing overflows it), as in a
// browser. Blitz's measure of a text control ignored the known width and took the available space as its content.
document.body.style.margin = "0";
const box = document.createElement("div");
box.style.cssText = "position:absolute;left:0;top:0;width:110px;height:110px;box-sizing:border-box;padding:4px;display:flex;flex-direction:column;gap:2px";
const input = document.createElement("input");
input.style.cssText = "width:70px";
const area = document.createElement("textarea");
area.style.cssText = "width:70px;height:30px";
box.append(input, area);
document.body.appendChild(box);
console.log("input", input.scrollWidth === input.clientWidth, input.scrollHeight === input.clientHeight);
console.log("textarea", area.scrollWidth === area.clientWidth);
console.log("box", box.scrollWidth, box.clientWidth, box.scrollHeight, box.clientHeight);
window.close();
