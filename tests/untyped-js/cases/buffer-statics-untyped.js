// Node's Buffer statics with untyped values: concat over a list of chunks an event handed over, from, alloc,
// byteLength, compare, isEncoding, and Buffer kept in a variable (todometer's local API reads a posted body with
// `Buffer.concat(chunks).toString()`).
const chunks = [];
const add = (c) => chunks.push(c);
add(Buffer.from("he"));
add(Buffer.from("llo"));
const joined = Buffer.concat(chunks);
console.log(joined.toString(), joined.length, Buffer.isBuffer(joined));
const B = Buffer;
console.log(B.byteLength("héllo"), B.alloc(3).length, B.compare(B.from("a"), B.from("b")), B.isEncoding("utf8"), typeof B.from, B === Buffer);
const parts = JSON.parse('["x","y"]');
console.log(Buffer.from(parts.join("")).toString("hex"), Buffer.concat(parts.map((s) => Buffer.from(s))).toString(), Buffer.concat(chunks, 3).toString());
