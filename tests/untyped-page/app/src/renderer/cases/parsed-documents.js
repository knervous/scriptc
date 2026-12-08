// @ts-nocheck
// DOMParser builds the document a browser does: what comes before the body's content goes into the head or away.
const parse = (text) => { const d = new DOMParser().parseFromString(text, "text/html"); return [d.head.innerHTML, d.body.innerHTML, d.body.className, d.title, d.documentElement.getAttribute("lang")].join("|"); };
for (const text of ["<p>a</p>", "<style>b{}</style><p>b</p>", "<!-- c --><p>c</p>", "  <u>d</u> ", "<html lang=de><head><title>t</title></head><body class=k>e</body></html>", "", "<td>f</td>", "<template><i>g</i></template>h", "<!doctype html>i"]) console.log(JSON.stringify(parse(text)));
console.log(document.cookie === "", "cookie" in document, "referrer" in document);
