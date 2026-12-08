// A promise queue over untyped operations, as a lifecycle serializer writes it (serialized-operations.ts): each result
// is the operation's own value, and a rejection reaches its caller without stopping the queue.
let lifecycle = Promise.resolve();
export function serialize(operation) {
  const result = lifecycle.then(operation);
  lifecycle = result.then(() => void 0, () => void 0);
  return result;
}
export const operations = {
  record: async () => ({ mode: "dom", reason: "admission failed" }),
  number: () => 42,
  string: async () => "text",
  thenable: () => Promise.resolve("adopted"),
  rejects: async () => { throw new Error("refused"); },
  after: async () => "the queue continues",
};
