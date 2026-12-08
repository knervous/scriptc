// @needs-jsdom: the page's elements
// A range input's value: halfway until something sets it, always within its limits and on a step, following its
// `value` attribute until script sets it.
const s = document.createElement("input");
const log = (...parts: unknown[]): void => { console.log(parts.map(String).join(" ")); };
const put = (name: string, value: string): void => { s.setAttribute(name, value); };
s.type = "range";
log("default", s.value, s.valueAsNumber, s.getAttribute("value"));
for (const text of ["33.4", "500", "x", "-3"]) { s.value = text; log(text, s.value); }
put("min", "0"); put("max", "1"); put("step", "0.05");
log("limits", s.value);
for (const text of ["0.33", "0.375"]) { s.value = text; log(text, s.value); }
s.valueAsNumber = 0.7;
log("number", s.value);
s.stepUp();
log("stepUp", s.value);
s.stepDown(3);
log("stepDown 3", s.value);
put("step", "any");
s.value = "0.123456";
log("any", s.value);
put("min", "10"); put("max", "5"); put("step", "1");
log("max below min", s.value);
put("min", "3"); put("max", "20"); put("step", "4");
s.value = "20";
log("steps from min", s.value);
put("value", "8");
log("attribute after", s.value);

const f = document.createElement("input");
f.setAttribute("value", "70");
f.type = "range";
log("from text", f.value);
f.setAttribute("value", "20");
log("clean", f.value, f.defaultValue);
f.value = "40";
f.setAttribute("value", "10");
log("dirty", f.value, f.defaultValue);
log("clone", (f.cloneNode() as HTMLInputElement).value);

const g = document.createElement("input");
g.type = "range";
g.max = "10";
g.min = "-10";
g.step = "5";
log("properties", g.value, g.min, g.max, g.step);
for (const text of ["2.5", "-2.5", "7.5", "1e1", " 5"]) { g.value = text; log("set", text, g.value); }
