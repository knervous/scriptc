// A predicate that always throws is a predicate: its call never comes back with an answer.
const list = [{ id: "a" }, { id: "b" }];
const none: { id: string }[] = [];
const stop = (what: string): never => { throw new Error(`stopped ${what}`); };
const run = (name: string, f: () => unknown) => { try { console.log(name, f()); } catch (e) { console.log(name, (e as Error).message); } };
run("filter", () => list.filter((item) => { throw new Error(`no ${item.id}`); }).length);
run("filter none", () => none.filter((item) => { throw new Error(`no ${item.id}`); }).length);
run("some", () => list.some((item) => { throw new Error(`no ${item.id}`); }));
run("every", () => none.every(() => { throw new Error("no"); }));
run("find", () => list.find((item) => stop(item.id)));
run("findIndex", () => none.findIndex((item) => stop(item.id)));
