// A todo list: a keyed list, a controlled input, commands (saving to localStorage, focusing after the patch), and the
// router for the filter (`/`, `/active`, `/done` as the URL's path).
import { afterCommit, currentPath, h, linkClick, onPath, only, program, withCmds, type Cmd, type Next, type Sub, type VElement } from "@scriptw/lui";

type Item = { id: number; text: string; done: boolean };
type Filter = "all" | "active" | "done";
type Model = { items: Item[]; draft: string; filter: Filter; nextId: number };
type Msg =
  | { kind: "draft"; text: string }
  | { kind: "add" }
  | { kind: "toggle"; id: number }
  | { kind: "remove"; id: number }
  | { kind: "clearDone" }
  | { kind: "path"; path: string };

const STORE = "lui-example-todo";

const filterOf = (path: string): Filter => (path === "/active" ? "active" : path === "/done" ? "done" : "all");

/** The saved items, or none: whatever is stored is checked field by field before it is trusted. */
function load(): Item[] {
  const raw = localStorage.getItem(STORE);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: Item[] = [];
    for (const x of parsed) {
      if (typeof x === "object" && x !== null && typeof x.id === "number" && typeof x.text === "string" && typeof x.done === "boolean") {
        items.push({ id: x.id, text: x.text, done: x.done });
      }
    }
    return items;
  } catch {
    return [];
  }
}

/** A command: the items to localStorage. */
const save = (items: Item[]): Cmd<Msg> => () => localStorage.setItem(STORE, JSON.stringify(items));

/** A command run after the patch: the new-item field focused, as the list it sits above has just changed. */
const focusDraft: Cmd<Msg> = afterCommit<Msg>(() => {
  const field = document.getElementById("draft");
  if (field !== null) (field as HTMLInputElement).focus();
});

function init(): Next<Model, Msg> {
  const items = load();
  let nextId = 1;
  for (const item of items) if (item.id >= nextId) nextId = item.id + 1;
  return only({ items, draft: "", filter: filterOf(currentPath()), nextId });
}

const changed = (m: Model, items: Item[], extra: Cmd<Msg>[] = []): Next<Model, Msg> =>
  withCmds({ items, draft: m.draft, filter: m.filter, nextId: m.nextId }, [save(items), ...extra]);

function update(msg: Msg, m: Model): Next<Model, Msg> {
  switch (msg.kind) {
    case "draft": return only({ items: m.items, draft: msg.text, filter: m.filter, nextId: m.nextId });
    case "add": {
      const text = m.draft.trim();
      if (text === "") return only(m);
      const items = [...m.items, { id: m.nextId, text, done: false }];
      return withCmds({ items, draft: "", filter: m.filter, nextId: m.nextId + 1 }, [save(items), focusDraft]);
    }
    case "toggle": return changed(m, m.items.map((i) => (i.id === msg.id ? { id: i.id, text: i.text, done: !i.done } : i)));
    case "remove": return changed(m, m.items.filter((i) => i.id !== msg.id), [focusDraft]);
    case "clearDone": return changed(m, m.items.filter((i) => !i.done));
    case "path": return only({ items: m.items, draft: m.draft, filter: filterOf(msg.path), nextId: m.nextId });
  }
}

const itemView = (item: Item, send: (msg: Msg) => void): VElement =>
  h("li", { class: item.done ? "done" : "" }, [
    h("label", null, [
      h("input", { type: "checkbox", checked: item.done, onChange: () => send({ kind: "toggle", id: item.id }) }, null),
      h("span", null, item.text),
    ]),
    h("button", { "aria-label": `remove ${item.text}`, onClick: () => send({ kind: "remove", id: item.id }) }, "×"),
  ], item.id);

const filterLink = (m: Model, filter: Filter, path: string, label: string): VElement =>
  h("a", { href: path, class: m.filter === filter ? "on" : "", onClick: linkClick(path) }, label, filter);

function view(m: Model, send: (msg: Msg) => void): VElement {
  const shown = m.items.filter((i) => (m.filter === "all" ? true : m.filter === "done" ? i.done : !i.done));
  const left = m.items.filter((i) => !i.done).length;
  return h("main", { class: "todo" }, [
    h("h1", null, "Todo"),
    h("form", { onSubmit: (event) => { event.preventDefault(); send({ kind: "add" }); } }, [
      h("input", { id: "draft", placeholder: "What needs doing?", value: m.draft,
        onInput: (event) => send({ kind: "draft", text: (event.target as HTMLInputElement).value }) }, null),
      h("button", { type: "submit", disabled: m.draft.trim() === "" }, "Add"),
    ]),
    h("ul", { class: "items" }, shown.map((item) => itemView(item, send))),
    h("footer", null, [
      h("span", { "data-id": "left" }, `${left} left`),
      h("nav", null, [filterLink(m, "all", "/", "All"), filterLink(m, "active", "/active", "Active"), filterLink(m, "done", "/done", "Done")]),
      h("button", { disabled: left === m.items.length, onClick: () => send({ kind: "clearDone" }) }, "Clear done"),
    ]),
  ]);
}

const subscriptions = (_m: Model): readonly Sub<Msg>[] => [onPath<Msg>((path) => ({ kind: "path", path }))];

program<Model, Msg>({ init: init(), update, view, subscriptions, name: "todo" }, document.getElementById("app")!);
