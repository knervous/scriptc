// Floats sit side by side, and a box fitted to its content counts them. A text area with a width in percent does not hold a flex row open.
const measure = (name, html) => {
  const root = document.createElement("div");
  root.style.cssText = "position:absolute;width:419px;left:0;top:0;font:13px Menlo";
  root.innerHTML = html;
  document.body.append(root);
  console.log("floats", name, [...root.querySelectorAll("[data-n]")].map((e) => { const b = e.getBoundingClientRect(); return `${e.dataset.n}:${b.left}+${b.width}`; }).join(" "));
  root.remove();
};
const item = (n, width, more = "") => `<div data-n="${n}" style="float:left;height:20px;width:${width}px;${more}"></div>`, two = item(1, 20) + item(2, 20);
for (const outer of ["block", "flex"]) for (const at of ["left:2px", "right:2px", "left:2px;display:inline-block"])
  measure(`${outer} ${at}`, `<div style="position:relative;height:50px;display:${outer}"><div data-n="box" style="position:absolute;${at}">${two}</div></div>`);
measure("inline-block", `<div data-n="box" style="display:inline-block">${two}</div>`);
measure("float", `<div data-n="box" style="float:left">${two}</div>`);
measure("flex item", `<div style="display:flex"><div data-n="box">${two}</div></div>`);
measure("little room", `<div style="position:relative;width:30px"><div data-n="box" style="position:absolute">${two}</div></div>`);
measure("clear", `<div data-n="box" style="position:absolute">${item(1, 20)}${item(2, 30, "clear:left")}${item(3, 5, "float:right")}</div>`);
measure("text area", `<div style="display:flex"><div data-n="field" style="flex:1"><textarea style="width:100%;box-sizing:border-box"></textarea></div><div data-n="rest" style="width:400px"></div></div>`);
