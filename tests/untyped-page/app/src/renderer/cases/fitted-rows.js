// A flex row fitted to little room shrinks to its narrowest content, text-wrap: nowrap holds a line together, and the
// system font spaces small text wider than large (its optical size).
const letters = document.createElement("div");
letters.style.cssText = "position:absolute;font:16px Menlo;white-space:pre";
letters.textContent = "alpha";
document.body.append(letters);
const five = letters.getBoundingClientRect().width;
letters.remove();
const fit = (name, html) => {
  const room = document.createElement("div");
  room.style.cssText = "position:absolute;width:2px;font:16px Menlo";
  room.innerHTML = html;
  document.body.append(room);
  const box = room.firstElementChild.getBoundingClientRect();
  console.log("fitted", name, Math.round(box.width / five * 2) / 2, Math.round(box.height / 19));
  room.remove();
};
const words = "<span>alpha alpha</span><span>gamma gamma</span>";
fit("row", `<div style="position:absolute;display:flex">${words}</div>`);
fit("row in a block", `<div style="position:absolute"><div style="display:flex">${words}</div></div>`);
fit("row that wraps", `<div style="position:absolute;display:flex;flex-wrap:wrap">${words}</div>`);
fit("row with a width", `<div style="position:absolute;display:flex;width:${five * 3}px">${words}</div>`);
fit("text-wrap", '<div style="position:absolute;text-wrap:nowrap">alpha alpha</div>');
const perPixel = (size) => {
  const text = document.createElement("span");
  text.style.cssText = `position:absolute;white-space:pre;font:${size}px system-ui`;
  text.textContent = "Text in the system font, long enough to measure";
  document.body.append(text);
  const width = text.getBoundingClientRect().width / size;
  text.remove();
  return width;
};
console.log("fitted", "optical size", perPixel(12) > perPixel(40) * 1.05);
