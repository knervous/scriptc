// Controlled inputs and a form: typing (the value set as the browser does, then an input event), a value the state
// changes back, a checkbox, a select, a textarea, and a submit React's handler cancels.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
const submitted = [];
function Form() {
  const [name, setName] = useState(""), [done, setDone] = useState(false), [pick, setPick] = useState("b"), [note, setNote] = useState("x");
  return h("form", { onSubmit: (e) => { e.preventDefault(); submitted.push(`${name}|${done}|${pick}|${note}`); } },
    h("input", { id: "name", value: name, onChange: (e) => setName(e.target.value.toUpperCase()) }),
    h("input", { id: "done", type: "checkbox", checked: done, onChange: (e) => setDone(e.target.checked) }),
    h("select", { id: "pick", value: pick, onChange: (e) => setPick(e.target.value) }, ["a", "b", "c"].map((v) => h("option", { key: v, value: v }, v.toUpperCase()))),
    h("textarea", { id: "note", value: note, onChange: (e) => setNote(e.target.value) }),
    h("output", null, `${name}/${done}/${pick}/${note}`),
    h("button", { type: "submit" }, "save"));
}
/** Sets a field's value the way typing does (the prototype's setter, which React's value tracker does not see), then the event. */
function type(field, value, event = "input") {
  const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(field, value);
  field.dispatchEvent(new Event(event, { bubbles: true }));
}
rung("controlled inputs and a form", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(Form));
  await settle(() => host.querySelector("output") !== null, "the first commit");
  const out = () => host.querySelector("output").textContent, $ = (s) => host.querySelector(s);
  type($("#name"), "ada");
  await settle(() => out().startsWith("ADA/"), "the name");
  console.log(" ", out(), "field:", $("#name").value);
  $("#done").click();
  await settle(() => out().includes("/true/"), "the checkbox");
  type($("#pick"), "c", "change");
  await settle(() => out().includes("/c/"), "the select");
  type($("#note"), "two\nlines");
  await settle(() => out().endsWith("lines"), "the textarea");
  console.log(" ", JSON.stringify(out()), "checked:", $("#done").checked, "selected:", $("#pick").selectedIndex);
  $("form").requestSubmit();
  console.log("  submitted:", JSON.stringify(submitted));
  root.unmount();
});
