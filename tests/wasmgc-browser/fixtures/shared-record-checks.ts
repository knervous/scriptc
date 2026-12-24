// @native-only: the engine model checks an untyped value into a record by reading its page object
// Untyped values checked into typed records: every check finds its object, reads its fields and tests the order of its keys through
// shared functions (SCRIPTC_WASMGC_NO_SHARED_RECORD_CHECKS=1 spells them out per type again). A record built from an object with
// other keys, or the declared ones in another order, still lists what the object lists (shared-record-check-failures: what a value that does not fit answers).
interface Point { x: number; y: number }
interface Named { name: string; tag?: string; at?: Point; on?: boolean; size?: number }
interface Deep { id: number; inner: Named; list: Point[]; either: number | string; maybe: Point | null; any: unknown }
interface Dict { kind: string; [key: string]: string }

const parse = (text: string): any => JSON.parse(text);
const named = (v: any): Named => v as Named;
const deep = (v: any): Deep => v as Deep;
const dict = (v: any): Dict => v as Dict;
const point = (v: any): Point => v as Point;

/* Optional fields set, unset, undefined; keys in and out of the declared order; keys the type does not have. */
for (const text of ['{"name":"a"}', '{"name":"b","tag":"t"}', '{"tag":"t","name":"c"}', '{"name":"d","size":0,"on":false}', '{"name":"e","extra":1}',
  '{"extra":[1],"name":"f","at":{"y":2,"x":1}}', '{"name":"g","at":{"x":1,"y":2,"z":3},"on":true}', '{"on":true,"size":-0.5,"tag":"","name":""}']) {
  const v = named(parse(text));
  console.log(v.name, v.tag, v.on, v.size, v.at?.x, v.at?.y, "|", Object.keys(v).join(), "|", JSON.stringify(v));
}

/* Nested records, arrays, unions and untyped fields. */
const d = deep(parse('{"id":7,"inner":{"name":"n","size":3},"list":[{"x":1,"y":2},{"y":4,"x":3}],"either":"s","maybe":null,"any":{"k":[1,2]}}'));
console.log(d.id, d.inner.name, d.inner.size, d.list.map((p) => p.x + p.y).join(), d.either, d.maybe, JSON.stringify(d.any), JSON.stringify(d));
d.inner.size = 9; d.either = 5; d.maybe = { x: 0, y: 0 };
console.log(d.inner.size, d.either, d.maybe.x, JSON.stringify(d));

/* A typed record of another type, a class instance and a getter as the source. */
const other = { y: 5, x: 6, label: "l" };
const fromTyped = point(other as any);
console.log(fromTyped.x, fromTyped.y);
let reads = 0;
const counted: any = { get x() { reads++; return 1; }, y: 2 };
const c = point(counted);
console.log(c.x, c.y, reads > 0);

/* An index signature takes the undeclared keys, in the object's order. */
const words = dict(parse('{"kind":"k","b":"2","a":"1"}'));
words.c = "3"; words.a = "one";
console.log(words.kind, words.a, words.b, words["none"], JSON.stringify(words));

/* One object checked at several places: a field added later is there, and the same keys in one order every time. */
const shared = parse('{"name":"s"}');
const before = named(shared);
shared.size = 4;
console.log(named(shared).size, before.name, Object.keys(named(shared)).join());
export {};
