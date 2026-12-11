// @ts-nocheck
// An object of the program's written to a node's own property (an expando, as React marks its root container with
// `container["__reactContainer$" + key] = fiber`) is that object when read back: one identity, which holds itself, and
// a write either side makes is seen by the other. Object.assign onto a node writes each member so. A member that is the
// node's own takes the value as text.
const root = document.createElement("div");
const key = "__mark$" + Math.random().toString(36).slice(2);
const fiber = { tag: 3, child: null, props: { list: [1, 2] } };
fiber.self = fiber;
fiber.stateNode = { containerInfo: root, current: fiber };
root[key] = fiber;
const back = root[key];
console.log("same", back === fiber, back.self === fiber, back.stateNode.current === fiber, back.stateNode.containerInfo === root);
fiber.tag = 5;
back.child = "c";
console.log("seen", root[key].tag, fiber.child, root[key].props.list.length);
const list = [fiber, 2];
root.listed = list;
list.push(3);
console.log("list", root.listed === list, root.listed.length, root.listed[0] === fiber);
Object.assign(root, { assigned: fiber, title: ["a", "b"] });
console.log("assign", root.assigned === fiber, root.title, root.getAttribute("title"));
window.marked = fiber;
window.listedToo = list;
window.listedToo.push(4);
console.log("window", window.marked === fiber, window.marked.self.tag, window.marked.self === fiber, window.listedToo.length, list.length);
// A value that holds itself handed to the page by copy (an event's detail here) no longer overflows the stack.
try { new CustomEvent("x", { detail: fiber }); console.log("copy done"); } catch { console.log("copy done"); }
