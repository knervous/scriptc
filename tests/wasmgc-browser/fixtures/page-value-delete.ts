// @needs-jsdom: a window and its elements (the native page it was written for has its own)
// `delete` on the page's own objects: a property put on `window`, a data
// attribute, a property put on an element.
declare global { interface Window { __probe?: (name: string) => string } }
(globalThis as { auditRealDom?: () => unknown }).auditRealDom?.();
const document = window.document;
window.__probe = (name) => `probe ${name}`;
console.log("__probe" in window, window.__probe("a"));
delete window.__probe;
console.log("__probe" in window, String(window.__probe));
delete window.__probe;

const box = document.createElement("div");
box.dataset["state"] = "open";
box.dataset["side"] = "left";
delete box.dataset["state"];
console.log(box.outerHTML, box.hasAttribute("data-state"));

const marked = box as HTMLElement & { mark?: string };
marked.mark = "seen";
console.log("mark" in box);
delete marked.mark;
console.log("mark" in box, String(marked.mark));

// The methods of a list of page objects.
const made = ["b", "c", "a", "d"].map((id) => { const el = document.createElement("i"); el.id = id; return el; });
const ids = (list: readonly HTMLElement[]): string => list.map((el) => el.id).join("");
const elements: HTMLElement[] = [...made];
console.log(ids(elements.splice(1, 2)), ids(elements));
elements.splice(1, 0, made[1]!, made[2]!);
console.log(ids(elements), elements.lastIndexOf(made[2]!));
elements.sort((a, b) => a.id < b.id ? -1 : 1);
console.log(ids(elements), elements[0] === made[2]);
console.log(elements.findLast((el) => el.id < "c")?.id, elements.findLastIndex((el) => el.id > "x"));
console.log(elements.flatMap((el) => [el, el]).length, elements.reduceRight((text, el) => text + el.id, ""));
console.log(ids(elements.splice(0)), elements.length);
export {};
