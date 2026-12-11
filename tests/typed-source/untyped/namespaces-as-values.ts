// The Reflect and JSON objects read as values.
const reflect = typeof Reflect !== "undefined" && Reflect, json = JSON;
console.log(typeof reflect, reflect && typeof reflect.apply, reflect && reflect.has({ a: 1 }, "a"));
console.log(typeof json, typeof json.parse, json.stringify(json.parse("[1]")));
if (reflect) { const { apply, construct } = reflect; console.log(apply(Math.max, null, [1, 4, 2]), typeof construct); }
export {};
