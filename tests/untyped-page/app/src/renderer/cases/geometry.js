// @ts-nocheck
// Boxes, ranges and hit tests, rounded: the two text engines agree on a monospaced font's advance to about a pixel.
const host = document.getElementById("host"), near = (n) => Math.round(n / 4) * 4;
host.innerHTML = '<div class="a" style="position:absolute;top:10px;left:20px;width:100px;height:40px"><span class="k">let x</span></div>';
const a = host.firstChild, text = host.querySelector(".k").firstChild;
console.log(a.offsetTop, a.offsetLeft, a.offsetWidth, a.offsetHeight, a.clientHeight, a.offsetParent === host);
const r = document.createRange(); r.setStart(text, 1); r.setEnd(text, 3);
const rects = r.getClientRects(); console.log(rects.length, near(rects[0].left), near(rects[0].width));
console.log(document.elementFromPoint(25, 15) === host.querySelector(".k"), document.elementsFromPoint(100, 45)[0] === a, document.caretRangeFromPoint(21, 18).startContainer === text);
a.setAttribute("data-q", "1"); a.ariaLabel = "y"; console.log(a.getAttributeNames().join(), a.getAttributeNode("data-q").value, a.getAttribute("aria-label"));
host.innerHTML = "";
