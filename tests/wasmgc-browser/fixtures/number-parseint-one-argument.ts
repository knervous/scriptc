// Number.parseInt with its radix omitted (zod's floatSafeRemainder: Number.parseInt(val.toFixed(n).replace(".", ""))):
// the same function as the global parseInt, radix 0.
const vals = ["42", "0x1f", "  12px", "-0", "", "abc", "08", "1e3"];
console.log(vals.map((s) => Number.parseInt(s)).join(","));
console.log(Number.parseInt((1.25).toFixed(2).replace(".", "")));
const u: unknown = "17";
console.log(Number.parseInt(u as string));
