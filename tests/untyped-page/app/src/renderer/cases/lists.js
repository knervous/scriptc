// DOM lists and classes are iterable: spread, for-of, Array.from, keys and entries; no-break spaces in innerHTML.
const list = document.createElement("ul"); list.innerHTML = "<li>a</li><li>b</li>"; document.body.append(list);
console.log("1", [...list.childNodes].length);
const a = [...list.childNodes]; console.log("2", a.length);
console.log("3", [...list.querySelectorAll("li")].length);
console.log("4", [...list.childNodes].map((n) => n.textContent).join());
const n = list.childNodes; console.log("5", n.length, [...n].length);
console.log("6", Array.from(list.childNodes).length, [0, ...list.childNodes].length);
console.log("7", [...list.classList, "z"].length);
const t = (k, f) => { try { console.log(k, f()); } catch (e) { console.log(k, "THREW", e.message); } };
t("from", () => Array.from(list.querySelectorAll("li")).map((l) => l.textContent).join());
t("from map", () => Array.from(list.children, (l) => l.textContent).join());
t("spread", () => [...list.childNodes].length);
t("of", () => { let s = ""; for (const l of list.querySelectorAll("li")) s += l.textContent; return s; });
t("forEach", () => { let s = ""; list.querySelectorAll("li").forEach((l, i) => { s += i + l.textContent; }); return s; });
t("classes", () => { list.className = "x y"; return [...list.classList].join() + Array.from(list.classList).length; });
t("entries", () => [...list.querySelectorAll("li").entries()].length);
t("nbsp", () => { list.innerHTML = "<li>a&nbsp;b &amp; &lt;c&gt;</li>"; return list.innerHTML + list.textContent.charCodeAt(1); });
