// `[value ?? []].flat()` over an untyped value: one entry, a list of them, or none.
interface Body { id: string; metadata?: Record<string, unknown> }
const bodies: Body[] = JSON.parse('[{"id":"a","metadata":{"node":"one"}},{"id":"b","metadata":{"node":["two","three"]}},{"id":"c"},{"id":"d","metadata":{}}]');
const taken = new Set(bodies.flatMap((body) => [body.metadata?.node ?? []].flat() as string[]));
console.log([...taken].join(), taken.has("two"), taken.size);
const mixed: unknown[] = [1, [2, [3]], "x"];
console.log(JSON.stringify(mixed.flat()), JSON.stringify(mixed.flat(2)));
export {};
