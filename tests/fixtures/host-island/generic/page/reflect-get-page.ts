// Reflect.get on a page value (a host element), against the same read written as o[k]: a method is a function, a
// property its value, a missing member undefined. Reflect.get answered undefined for every member of a page value.
const c = document.createElement("canvas");
c.width = 64;
document.body.appendChild(c);
const props = c as unknown as Record<string, unknown>;
for (const k of ["getBoundingClientRect", "width", "tagName", "nothingHere"]) {
  const viaReflect = Reflect.get(c, k);
  // Values compared; a method only by its type (each read of a host method is a new function value here).
  console.log(k, typeof viaReflect, typeof props[k], typeof viaReflect === "function" ? "-" : String(viaReflect === props[k]));
}
window.close();
