// An array with named properties beside its elements, read back by computed string keys.
export function readBack() {
  const list = [];
  list[0] = 10; list[1] = 20;
  list.label = "L";
  list["2.5"] = "half";
  const k = "label";
  return [list.label, list[k], list["label"], list["2.5"], list[0], list.length].join("|");
}
