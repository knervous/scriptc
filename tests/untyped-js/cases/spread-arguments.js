// Spread arguments of console.log, from a list, a set and a call.
const values = [1, "two", null], log = (...a) => console.log("log", ...a.map((x) => typeof x));
console.log("spread", ...values); console.log(...values, ...new Set(["a", "b"])); console.log(...[]); log(1, "x", undefined); console.info("last", ...values, "end");
