// Calls of builtin method names on receivers that do not have them: the TypeError names the call's callee.
const joinOf = (o) => o.join("-"), fixedOf = (o) => o.toFixed(1);
const attempt = (f, v) => { try { return String(f(v)); } catch (e) { return e.message; } };
export function messages() { return [attempt(joinOf, "text"), attempt(fixedOf, "7"), attempt(joinOf, { length: 0 })].join(" / "); }
