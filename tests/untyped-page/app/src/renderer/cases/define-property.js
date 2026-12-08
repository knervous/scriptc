// @ts-nocheck
function ensure(w, id) { if (typeof w.zid !== "number") Object.defineProperty(w, "zid", { get: () => id }); }
ensure(window, 7); console.log(window.zid); ensure(window, 8); console.log(window.zid, window.zid);
const m = new Map(); m.set(window.zid, { window, d: 1 }); console.log(m.get(7).d, window.zid);
const held = 1; Object.defineProperty(window, "winId", { get: () => 41 + held }); console.log(window.winId, typeof window.winId, "winId" in window);
const el = document.getElementById("host"); Object.defineProperty(el, "plain", { value: [1, 2] }); console.log(el.plain.length);
