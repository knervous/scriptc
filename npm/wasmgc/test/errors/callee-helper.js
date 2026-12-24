// A string has no `join`: the call goes through the loader, whose own source the engine quotes in the error.
const joined = (o) => o.join(",");
export function calleeText() {
  try { return String(joined("text")); } catch (e) { return e.message; }
}
