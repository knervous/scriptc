// A constant written `as const` goes where an interface with optional and open members is expected.
export {};
interface Schema { type?: string | string[]; enum?: unknown[]; required?: string[]; properties?: { [name: string]: Schema }; default?: any }
interface Metadata { readonly description: string | { value: string }; readonly args?: ReadonlyArray<{ readonly name: string; readonly isOptional?: boolean; readonly schema?: Schema }> }
const description = {
  description: "Find",
  args: [{ name: "args", schema: { properties: { text: { type: "string" }, regex: { type: "boolean" } } } }],
} as const;
class Command {
  readonly metadata: Metadata | undefined;
  constructor(options: { id: string; metadata?: Metadata }) { this.metadata = options.metadata; }
}
class Find extends Command { constructor() { super({ id: "find", metadata: description }); } }
console.log(JSON.stringify(new Find().metadata));
console.log(JSON.stringify(new Command({ id: "x", metadata: { description: "y", args: [{ name: "z", schema: { type: "object", required: ["to"] } }] } }).metadata));
