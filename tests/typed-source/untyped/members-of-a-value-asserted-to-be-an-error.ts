// `(err as Error).message` where err is unknown: a worker's error event or a plain object may stand for the error, and
// the member is read from the value as it is. (One it lacks still has the declared type: a missing name is not text.)
export {};
function warn(err: unknown): void { console.log((err as Error).message, (<Error>err).name, typeof (err as TypeError).stack); }
warn(new Error("plain"));
warn(new TypeError("typed"));
warn(JSON.parse('{"message":"an object with a message","name":"Event"}'));
warn({ message: "a literal", name: "Literal", stack: "here" });
function describe(e: any): string { return `${(e as RangeError).name}: ${(e as RangeError).message}`; }
console.log(describe(new RangeError("range")), describe({ name: "N", message: "m" }));
