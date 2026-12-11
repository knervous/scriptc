// @ts-nocheck
// JSON.stringify of a literal null root is "null", as of the other primitive roots (the compiler failed with an internal
// error on the null root: test262 JSON/stringify/value-primitive-top-level).
console.log(JSON.stringify(null), JSON.stringify(true), JSON.stringify(123), JSON.stringify("str"), JSON.stringify(undefined));
const same = (a, b) => a === b;
console.log(same(JSON.stringify(null), "null"), same(JSON.stringify(undefined), undefined), typeof JSON.stringify(null));
