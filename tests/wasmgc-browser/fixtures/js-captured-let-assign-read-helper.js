// Fluent UI's portal element factory: a captured `let` that starts undefined, assigned after a falsy guard returned,
// then read right away (the read must see the new value, not the guard's undefined).
var initializeElementFactory = () => {
  let currentElement = void 0;
  function get(targetRoot, forceCreation) {
    if (currentElement) return currentElement;
    if (forceCreation) {
      currentElement = targetRoot.ownerDocument.createElement("div");
      targetRoot.appendChild(currentElement);
    }
    return currentElement;
  }
  function dispose() {
    if (currentElement) {
      currentElement.remove();
      currentElement = void 0;
    }
  }
  return { get, dispose };
};
export function run(out) {
  // A stand-in for the DOM (Node has none): an element factory on ownerDocument, and a parent that keeps its children.
  const make = (tag) => { const el = { tagName: tag.toUpperCase(), parent: null, remove() { this.parent.childNodes.splice(this.parent.childNodes.indexOf(this), 1); } }; return el; };
  const root = { ownerDocument: { createElement: make }, childNodes: [], get firstChild() { return this.childNodes[0]; },
    appendChild(child) { if (!child) throw new TypeError("appendChild: not a node"); child.parent = this; this.childNodes.push(child); return child; } };
  const factory = initializeElementFactory();
  out(String(factory.get(root, false)));
  const made = factory.get(root, true);
  out(`${made.tagName} ${root.childNodes.length} ${root.firstChild === made} ${factory.get(root, true) === made}`);
  factory.dispose();
  out(`${root.childNodes.length} ${String(factory.get(root, false))}`);
}
