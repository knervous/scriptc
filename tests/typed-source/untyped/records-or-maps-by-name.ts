// A literal whose keys are all computed, where a record or a map by name is expected.
interface Schema { type?: string | string[]; default?: unknown; description?: string; properties?: { [k: string]: Schema } }
const keys = { a: "editor.a", b: "editor.b" };
class Option { schema: Schema | { [path: string]: Schema } | undefined; constructor(schema?: Schema | { [path: string]: Schema }) { this.schema = schema; } }
const isOne = (x: Schema | { [path: string]: Schema }): x is Schema => typeof x.type !== "undefined";
const list = [new Option({ [keys.a]: { type: ["boolean", "string"], default: 1 }, [keys.b]: { type: "string" } }), new Option({ type: "number", description: "d" }), new Option()];
for (const { schema } of list) if (schema) { if (isOne(schema)) console.log("one", schema.type, schema.description); else for (const k in schema) if (Object.hasOwn(schema, k)) console.log(k, JSON.stringify(schema[k])); }
