// @window 400x300
// A scroll container clips its content for hit testing on every side, as a browser hit-tests it: a point above the
// container, over content scrolled up past its top, hits what is under the container, not the content. The document's
// hit test answers the scrolled content there (a known difference, found by the compositor-layer guards: layers-scroll
// leaves that hit out); below the container it is right. #scroller (overflow hidden) is at 40..260 x 40..200, scrolled
// by 150px; #tall in it runs from 120px down its content, so it shows from the scroller's top and is clipped above it.
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

document.body.style.margin = "0";
const scroller = box(document.body, "scroller", "position:absolute;left:40px;top:40px;width:220px;height:160px;overflow:hidden");
const content = box(scroller, "content", "position:relative;width:220px;height:600px");
box(content, "tall", "position:absolute;left:130px;top:120px;width:60px;height:400px;background:rgb(0,160,0)");
requestAnimationFrame(() => {
  scroller.scrollTop = 150;
  requestAnimationFrame(() => {
    console.log(`inside ${hit(190, 60)}`);
    console.log(`above ${hit(190, 30)}`);
    console.log(`below ${hit(190, 210)}`);
    window.close();
  });
});
