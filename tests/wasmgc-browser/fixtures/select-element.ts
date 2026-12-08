// @needs-jsdom: the page's elements
// A select's value and which of its options is selected: the first enabled one until something is chosen, the last one
// marked, none when script names no option, and the first again once the options change.
const s = document.createElement("select");
const log = (...parts: unknown[]): void => { console.log(parts.map(String).join(" ")); };
const option = (text: string, value?: string): HTMLOptionElement => {
  const o = document.createElement("option");
  o.textContent = text;
  if (value !== undefined) o.value = value;
  return o;
};
s.value = "x";
log("none", s.selectedIndex, JSON.stringify(s.value), s.options.length);
s.append(option(" a  a "), option("b"), option("c", "C"));
log("first", s.selectedIndex, JSON.stringify(s.value), s.options[0]!.selected);
s.value = "C";
log("value", s.selectedIndex, s.options[2]!.selected, s.options[0]!.selected, s.selectedOptions.length, s.options[2]!.text);
s.value = "zz";
log("missing", s.selectedIndex, JSON.stringify(s.value), s.selectedOptions.length);
s.selectedIndex = 1;
log("index", s.value, s.options[1]!.index);
s.options[1]!.selected = false;
log("unset", s.selectedIndex);
s.options[2]!.selected = true;
s.options[2]!.remove();
log("removed", s.selectedIndex, s.length);
const late = option("new", "n");
late.selected = true;
s.add(late);
log("added", s.selectedIndex, s.value, late.defaultSelected);
s.remove(0);
log("remove(0)", s.length, s.value);
s.options[0]!.disabled = true;
s.value = "zz";
log("missing", s.selectedIndex);
s.append(option("z"));
log("after append", s.selectedIndex, s.value);
s.length = 0;
log("emptied", s.selectedIndex, s.options.length);
s.innerHTML = "<option disabled>d</option><optgroup label=g><option>e</option></optgroup>";
log("disabled first", s.selectedIndex, s.value, s.type);
s.multiple = true;
for (const o of Array.from(s.options)) o.selected = true;
log("multiple", s.type, s.selectedOptions.length, s.selectedIndex, s.value);
log(s instanceof HTMLSelectElement, s.options[0] instanceof HTMLOptionElement, s.item(1)!.value);
