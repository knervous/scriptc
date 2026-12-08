// Element.getAnimations from untyped JavaScript (get-animations.ts, get-animations-running.ts).
export function quiet() {
  const box = document.createElement("div");
  box.style.cssText = "width:40px;height:40px;background:red";
  const inner = document.createElement("span");
  box.appendChild(inner);
  document.body.appendChild(box);
  return [
    `own ${box.getAnimations().length}`,
    `subtree ${box.getAnimations({ subtree: true }).length}`,
    `array ${Array.isArray(box.getAnimations())}`,
  ];
}

export function running() {
  const style = document.createElement("style");
  style.textContent = "@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }";
  document.head.appendChild(style);
  const box = document.createElement("div");
  const inner = document.createElement("div");
  inner.style.cssText = "width:20px;height:20px;animation:spin 1s linear infinite";
  box.appendChild(inner);
  document.body.appendChild(box);
  const lines = [];
  try {
    const own = inner.getAnimations();
    lines.push(`own ${own.length} ${own[0]?.animationName}`);
    lines.push(`subtree ${box.getAnimations({ subtree: true }).length} parent ${box.getAnimations().length}`);
  } catch (e) {
    lines.push(`threw ${e.name}`);
  }
  return lines;
}
