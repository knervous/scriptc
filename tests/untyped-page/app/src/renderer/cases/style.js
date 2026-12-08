// @ts-nocheck
const t = (k, f) => { try { console.log(k, f()); } catch (e) { console.log(k, "THREW", e.message); } };
t("a", () => { const s = document.createElement("div"); s.style.setProperty("--k", "1"); return s.getAttribute("style"); });
t("b", () => { const s = document.createElement("div"); s.style.color = "red"; s.style.setProperty("--k", "1"); return s.getAttribute("style"); });
const u = document.createElement("div");
t("c", () => { u.style.setProperty("--k", "1"); return u.getAttribute("style"); });
const s = document.createElement("div");
t("d", () => { s.style.setProperty("--k", "1"); return s.getAttribute("style"); });
t("e", () => { s.style.color = ""; s.style.removeProperty("--k"); return s.outerHTML + typeof s.style.setProperty; });
const ringed = document.createElement("div");
ringed.style.cssText = "outline: 1px solid -webkit-focus-ring-color; outline-offset: -1px; outline-color: rgb(1, 2, 3)";
document.body.append(ringed);
console.log("outline", getComputedStyle(ringed).outlineStyle, getComputedStyle(ringed).outlineWidth, getComputedStyle(ringed).outlineColor);
ringed.remove();

// A style element that is filled applies only while it is in the document.
const late = document.createElement("style"), styled = document.createElement("div"), width = () => getComputedStyle(styled).width;
late.textContent = ".late-styled { width: 7px }";
styled.className = "late-styled";
styled.style.position = "absolute";
document.body.append(styled);
const unset = width();
document.head.append(late);
const set = width();
late.remove();
late.textContent = ".late-styled { width: 8px }";
console.log(unset, set, width());
styled.remove();
