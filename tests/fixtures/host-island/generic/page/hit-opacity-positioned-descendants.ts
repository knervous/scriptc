// @window 800x500
// The hit test finds the positioned descendants of an opacity group whose containing block lies outside it, where they
// show, before and after the window scrolls, as a browser answers (a guard: they stack in the group's stacking context,
// placed from their containing block). #group (position static, opacity 0.5, 5px padding, a line of text) sits in
// #inner (static, 50x20) in #wrap (position relative, at 20,40); its child #abs (absolute) is placed by #wrap at
// 220..260 x 50..90, its child #fixed (fixed) by the viewport at 300..340 x 300..340. The body is 2000px tall.
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.body.style.cssText = "margin:0;height:2000px";
const wrap = box(document.body, "wrap", "position:relative;left:20px;top:40px;width:400px;height:100px");
const inner = box(wrap, "inner", "width:50px;height:20px");
const group = box(inner, "group", "width:40px;height:20px;padding:5px;background:white;opacity:0.5;font:16px sans-serif");
group.appendChild(document.createTextNode("x"));
box(group, "abs", "position:absolute;left:200px;top:10px;width:40px;height:40px;background:rgb(0,0,255)");
box(group, "fixed", "position:fixed;left:300px;top:300px;width:40px;height:40px;background:rgb(0,160,0)");
requestAnimationFrame(() => {
  console.log(`abs ${hit(240, 70)}`);
  console.log(`fixed ${hit(320, 320)}`);
  console.log(`group ${hit(30, 45)}`);
  window.scrollTo(0, 20);
  requestAnimationFrame(() => {
    console.log(`scrolled abs ${hit(240, 50)}`);
    console.log(`scrolled fixed ${hit(320, 320)}`);
    console.log(`scrolled group ${hit(30, 25)}`);
    window.close();
  });
});
