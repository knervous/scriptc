// A record handed to a page type keeps its functions, also one that answers a record with methods of its own.
const closed: string[] = [];
const panel = { name: "panel", close() { closed.push("panel"); }, on: () => ({ close() { closed.push("listener"); } }) };
const view = { open: () => panel, depth: { open: () => panel } } as unknown as Window;
const opened = view.open() as unknown as typeof panel;
console.log(typeof view.open, opened.name, Object.keys(view).join());
opened.on().close();
opened.close();
console.log(closed.join());
export {};
