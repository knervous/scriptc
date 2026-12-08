// @ts-nocheck
const host = document.getElementById("host");
host.innerHTML = "<p>a  b\n c</p><div>d<br>e <b> f</b></div><span>g</span><div style='display:none'>h</div><pre>i  j\nk</pre>";
console.log(JSON.stringify(host.innerText));
host.innerText = "one\ntwo  three\n\nfour"; console.log(host.innerHTML, JSON.stringify(host.innerText));
const s = document.createElement("div"); s.style.color = "red"; s.style.setProperty("--k", "1"); console.log(s.outerHTML, s.cloneNode().outerHTML, s.hasAttribute("style")); s.style.color = ""; s.style.removeProperty("--k"); console.log(s.outerHTML);
const e = new CustomEvent("q", { detail: { a: [1] }, bubbles: true }); let got; document.body.addEventListener("q", (v) => { got = v.detail.a[0] + String(v instanceof CustomEvent); }); host.dispatchEvent(e); console.log(got);
const m = new MouseEvent("mousedown", { clientX: 5, button: 2, shiftKey: true, cancelable: true }); console.log(m.clientX, m.button, m.shiftKey, m.bubbles, m.cancelable);
