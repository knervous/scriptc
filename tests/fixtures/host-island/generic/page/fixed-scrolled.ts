// @window 400x300
// Fixed boxes of the root element stand against the viewport after the window scrolls, painted and hit where they
// show, as a browser has them. A z-indexed fixed box is placed from the root's stacking context, which tests for the
// root element as a box with no containing block of its own, and the root element has one (the document node): so it
// scrolls with the page (a known difference). The body is 2000px tall; #plain (fixed, red) is at 20..140 x 20..80,
// #raised (fixed, z-index 5, blue) at 200..320 x 20..80; the window scrolls by 100px. The page is rgb(230,230,230).
//
// @pixel 50,50 200,30,30,255 #plain where it stands
// @pixel 250,50 30,30,200,255 #raised where it stands
// @pixel 250,150 230,230,230,255 the page where #raised would be had it scrolled
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}
function box(id: string, css: string): void {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  document.body.appendChild(div);
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.cssText = "margin:0;height:2000px";
box("plain", "position:fixed;left:20px;top:20px;width:120px;height:60px;background:rgb(200,30,30)");
box("raised", "position:fixed;z-index:5;left:200px;top:20px;width:120px;height:60px;background:rgb(30,30,200)");
requestAnimationFrame(() => {
  window.scrollTo(0, 100);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    console.log(`plain ${hit(50, 50)}`);
    console.log(`raised ${hit(250, 50)}`);
    console.log(`below ${hit(250, 150)}`);
    window.close();
  }));
});
