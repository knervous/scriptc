// MutationObserver records (mutation-records.ts): a class toggle, a child appended and a text node's data edited
// under the observed root each give a record naming its type, target and (for an attribute) its name, as a browser's
// do. A caller that reads the records to tell a structural change from a content edit (an attribute on one element
// against text inside another) sees nothing in an empty list.
export function run(log, done) {
  const root = document.createElement("div");
  root.id = "root";
  const box = document.createElement("div");
  box.id = "box";
  const text = document.createTextNode("ab");
  box.appendChild(text);
  root.appendChild(box);
  document.body.appendChild(root);
  const steps = [
    () => { box.classList.add("moved"); },
    () => { root.appendChild(document.createElement("span")); },
    () => { text.data = "abc"; },
  ];
  let step = 0;
  const observer = new MutationObserver((records) => {
    log(`step ${step}: ${records.length} ${records.map((r) => `${r.type}:${r.target.id || r.target.nodeName}${r.attributeName ? `:${r.attributeName}` : ""}`).join(" ")}`);
    if (step === steps.length) { observer.disconnect(); done(); return; }
    steps[step++]();
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  requestAnimationFrame(() => steps[step++]());
}
