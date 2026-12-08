// @needs-jsdom: the page's elements
// Properties that reflect an attribute: a write sets the attribute (so a link made by script loads its stylesheet and an
// image its file), a read answers from it, and the same name on another element is a plain property.
const link = document.createElement("link");
link.rel = "stylesheet";
link.href = "https://example.test/late.css";
console.log(link.getAttribute("rel"), link.getAttribute("href"), link.href);
const a = document.createElement("a");
console.log(JSON.stringify(a.href), JSON.stringify(a.download), a.hasAttribute("href"));
a.setAttribute("href", "https://example.test/a/../b?x=1");
a.target = "_blank";
a.download = "b.txt";
console.log(a.href, a.getAttribute("target"), a.getAttribute("download"));
const img = document.createElement("img");
img.alt = "a tree";
img.src = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
console.log(img.getAttribute("alt"), img.getAttribute("src") === img.src);
const label = document.createElement("label");
label.htmlFor = "name";
console.log(label.getAttribute("for"), label.htmlFor);
const cell = document.createElement("td");
cell.colSpan = 3;
console.log(cell.getAttribute("colspan"), cell.colSpan, cell.rowSpan);
const details = document.createElement("details");
details.open = true;
console.log(details.hasAttribute("open"), details.open);
details.open = false;
console.log(details.hasAttribute("open"), details.open);
const box = document.createElement("div") as HTMLDivElement & { href?: string };
box.href = "plain";
console.log(box.href, box.hasAttribute("href"));
export {};
