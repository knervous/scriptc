// @ts-nocheck
// React's value tracker (react-dom's trackValueOnNode): a form control's `constructor` is its interface, whose
// prototype describes `value` and `checked` as accessors; the control takes an own accessor over them that calls the
// interface's getter and setter on itself, so a write through the node is seen by the tracker and still reaches the
// control. A node's own properties are what the program put there. Deleting the own accessor uncovers the interface's
// again.
const out = [];
const track = (node, field) => {
  const descriptor = Object.getOwnPropertyDescriptor(node.constructor.prototype, field);
  out.push(node.constructor.name, typeof descriptor, typeof descriptor?.get, typeof descriptor?.set, descriptor?.enumerable, descriptor?.configurable, node.hasOwnProperty(field));
  let current = "" + node[field];
  const { get, set } = descriptor;
  Object.defineProperty(node, field, { configurable: true, get() { return get.call(this); }, set(v) { current = "" + v; set.call(this, v); } });
  Object.defineProperty(node, field, { enumerable: descriptor.enumerable });
  return { get value() { return current; } };
};
const input = document.createElement("input");
document.body.appendChild(input);
const t = track(input, "value");
input.value = "typed";
const own = Object.getOwnPropertyDescriptor(input, "value");
input.mark = 1;
out.push(t.value, input.value, input.hasOwnProperty("value"), Object.keys(input).join(), typeof own.get, typeof own.set, own.enumerable, input.hasOwnProperty("mark"));
delete input.value;
input.value = "after";
out.push(t.value, input.value, input.hasOwnProperty("value"));
const box = document.createElement("input");
box.type = "checkbox";
const c = track(box, "checked");
box.checked = true;
out.push(c.value, box.checked);
const area = document.createElement("textarea");
const a = track(area, "value");
area.value = "lines";
out.push(a.value, area.value, area.constructor === HTMLTextAreaElement, input.constructor === HTMLInputElement);
input.remove();
console.log("value tracker", out.join(" "));
