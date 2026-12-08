// shadow-root-instanceof.ts: `instanceof ShadowRoot` where no node is in a shadow tree.
export function roots() {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const detached = document.createElement("span");
  return [
    `document ${document instanceof ShadowRoot}`,
    `root ${el.getRootNode() instanceof ShadowRoot} ${el.getRootNode() === document}`,
    `detached ${detached.getRootNode() instanceof ShadowRoot}`,
  ];
}
