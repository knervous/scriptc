// @native-only: the engine lane refuses a checked cast from untyped data to a record with a function field (not JSON-representable) at compile time
// @known-defect(native,native-any): JSON.parse(s) as T, with T a record that has a field of its own type and a function field, throws "TypeError: expected object" where the annotated form (const x: T = JSON.parse(s)) checks the same object fine
// @known-defect-expect: run: exit:1 expected object
// JSON.parse(s) checked into a record type by an annotation and by a cast: both are the same check of the parsed object
// against T, and both must give the record (Node: the object as parsed). The shape: a field of the record's own type
// and a function field, both optional and absent from the JSON.
interface Node2 {
  id: number;
  name: string;
  child?: Node2;
  onDrop?: (s: string) => number;
}
const text = '{"id":5,"name":"p"}';
const annotated: Node2 = JSON.parse(text);
console.log("annotated", annotated.id, annotated.name, annotated.child === undefined, annotated.onDrop === undefined);
const cast = JSON.parse(text) as Node2;
console.log("cast", cast.id, cast.name, cast.child === undefined, cast.onDrop === undefined);
