// @ts-nocheck
// Very long texts, scrolled (run.mjs reads the painted pixels, PAINTED there): only the lines that show are painted, text
// that is the scroll box's own child moves by the scroll distance once, and a text field scrolls by script.
const lines = [];
for (let i = 0; i < 40000; i++) lines.push(`line ${i}`);
const css = "position:fixed;top:0;width:40px;height:20px;z-index:99999;margin:0;box-sizing:border-box;font:10px/20px Helvetica;background:#ffffff;";
const marked = (left, more) => {
  const box = document.createElement("pre"), mark = document.createElement("span");
  box.style.cssText = css + `left:${left}px;overflow:hidden;` + more;
  mark.textContent = "xxxxxxxxxxxxxxxxxxxx";
  mark.style.cssText = "background:#0000ff;color:#0000ff";
  box.append(lines.slice(0, 1000).join("\n") + "\n", mark, "\n" + lines.join("\n"));
  document.body.append(box);
  box.scrollTop = 20000;
  return box;
};
console.log(marked(180, "").scrollTop, marked(240, "transform:rotate(90deg)").scrollTop);
const field = document.createElement("textarea");
field.style.cssText = css + "left:300px;border:0;padding:0;resize:none;white-space:pre;overflow:hidden";
field.value = lines.join("\n");
document.body.append(field);
field.scrollTop = 400;
console.log(field.scrollTop, field.scrollHeight);
field.scrollTop = 1e9;
console.log(field.scrollTop, field.scrollHeight - field.clientHeight);
field.scrollTop = -5;
console.log(field.scrollTop);
