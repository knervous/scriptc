// @needs-jsdom: the page's elements
// A color input's value is always "#rrggbb": any CSS color becomes that, anything else black, and it follows its `value`
// attribute until script sets it.
const field = document.createElement("input");
field.type = "color";
console.log("default", field.value);
field.setAttribute("value", "red");
console.log("attribute", field.value, field.defaultValue);
for (const text of ["#ABCDEF", "nope", "", "#0f0", "#00ff007f"]) {
  field.value = text;
  console.log("set", text, field.value);
}
field.setAttribute("value", "#010203");
console.log("after a write", field.value);
