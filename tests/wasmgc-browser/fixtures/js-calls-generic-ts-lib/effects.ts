export interface Range { min: number; max: number }
export interface Effect<P extends string = string> {
  readonly name: string;
  readonly parameters: Readonly<Record<P, Range>>;
  readonly capabilities: readonly ["webgpu"];
}
const defined = new WeakSet<Effect>();
export function defineEffect<P extends string>(definition: Effect<P>): Effect<P> {
  const entries = Object.entries<Range>(definition.parameters);
  if (!entries.length) throw new Error("no parameters");
  const parameters = Object.fromEntries(entries.map(([name, range]) => [name, Object.freeze({ ...range })])) as Record<P, Range>;
  const result = Object.freeze({ ...definition, parameters: Object.freeze(parameters), capabilities: Object.freeze(["webgpu"] as const) });
  defined.add(result);
  return result;
}
export function isDefined(e: Effect): boolean { return defined.has(e); }
