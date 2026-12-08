// Lists, unions and records that hold page values beside the program's own (the .out is Electron's answer).
class Label { text: string; constructor(t: string) { this.text = t; } }
function add<T extends Node>(parent: HTMLElement, ...kids: (T | string)[]): T | void { parent.append(...kids); if (kids.length === 1 && typeof kids[0] !== "string") return kids[0]; }
function el(tag: string, ...kids: Array<Node | string>): HTMLElement { const e = document.createElement(tag); for (const k of kids) if (typeof k === "string") e.appendChild(document.createTextNode(k)); else e.appendChild(k); return e; }
const box = el("div", "a", el("b", "x"), "c");
const i = add(box, el("i")); add(box, "t", el("u"));
const list: HTMLElement[] = [box, el("p")]; list.push(el("q", "z"));
const byName: Record<string, HTMLElement> = { box }; byName["last"] = list[2]!;
const mixed: (Label | HTMLElement)[] = [new Label("L"), box];
const name = (x: Label | HTMLElement): string => x instanceof Label ? x.text : x.tagName;
const pair: [HTMLElement, number] = [box, 4]; const [p0, p1] = pair;
const m = new Map<string, HTMLElement | string>([["a", box], ["b", "s"]]);
console.log(box.innerHTML, i ? (i as HTMLElement).tagName : "none", list.length, list.map((e) => e.tagName).join(), list.indexOf(box), list.includes(byName["last"]!));
console.log(Object.keys(byName).join(), mixed.map(name).join(), p0 === box, p1, typeof m.get("b"), m.get("a") === box);
let cur: HTMLElement | string | undefined = undefined; const set = (v: HTMLElement | string | undefined) => { cur = v; }; set(box); console.log(cur === box, typeof cur); set("k"); console.log(cur);
const kids = Array.from(box.children); console.log(kids.length, kids.map((k) => k.tagName).join(), [...box.childNodes].length);
