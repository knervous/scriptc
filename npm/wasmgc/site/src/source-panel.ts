// The source viewer's behaviour (the `.source` panel the example pages render): one file shown at a time by its tab, and
// Copy puts the shown file on the clipboard. A panel with a Before/After switch (`.source-sides`, the project-gen
// walkthrough) shows the chosen side of the chosen file, and its tabs name the file as that side calls it.
export function sourcePanels(root: ParentNode = document): void {
  for (const panel of root.querySelectorAll<HTMLElement>(".source")) {
    const panes = [...panel.querySelectorAll<HTMLElement>("pre.code")];
    const tabs = [...panel.querySelectorAll<HTMLButtonElement>(".source-tabs button")];
    const sides = [...panel.querySelectorAll<HTMLButtonElement>(".source-sides button")];
    let file = tabs.find((t) => t.getAttribute("aria-selected") === "true")?.dataset["file"] ?? "0";
    let side = panel.dataset["side"];
    const show = (): void => {
      for (const t of tabs) {
        t.setAttribute("aria-selected", String(t.dataset["file"] === file));
        const name = side ? t.dataset[side] : undefined;
        if (name) t.textContent = name;
      }
      for (const s of sides) s.setAttribute("aria-selected", String(s.dataset["side"] === side));
      for (const pane of panes) pane.hidden = pane.dataset["file"] !== file || (side !== undefined && pane.dataset["side"] !== side);
    };
    for (const tab of tabs) tab.addEventListener("click", () => { file = tab.dataset["file"] ?? file; show(); });
    for (const s of sides) s.addEventListener("click", () => { side = s.dataset["side"]; show(); });
    const copy = panel.querySelector<HTMLButtonElement>(".source-copy");
    copy?.addEventListener("click", () => {
      const shown = panes.find((pane) => !pane.hidden);
      if (!shown) return;
      void navigator.clipboard.writeText(shown.textContent ?? "").then(() => {
        copy.textContent = "Copied";
        setTimeout(() => { copy.textContent = "Copy"; }, 1200);
      });
    });
  }
}
