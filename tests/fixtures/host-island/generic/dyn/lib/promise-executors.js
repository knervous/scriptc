// `new Promise(executor)` with an untyped executor in JavaScript (promise-untyped-executor.ts).
export const forms = {
  sync: () => new Promise((resolve) => resolve("sync")),
  then: () => new Promise((resolve) => Promise.resolve().then(() => resolve("then"))),
  microtask: () => new Promise((resolve) => queueMicrotask(resolve)).then(() => "microtask"),
  microtaskWrapped: () => new Promise((resolve) => queueMicrotask(() => resolve("microtask-wrapped"))),
  timeout: () => new Promise((resolve) => setTimeout(resolve, 0)).then(() => "timeout"),
  timeoutWrapped: () => new Promise((resolve) => setTimeout(() => resolve("timeout-wrapped"), 0)),
  reject: () => new Promise((_resolve, reject) => reject(new Error("rejected"))),
  rejectLater: () => new Promise((_resolve, reject) => setTimeout(() => reject("later"), 0)),
  throws: () => new Promise(() => { throw new TypeError("thrown"); }),
  adoptsPromise: () => new Promise((resolve) => resolve(Promise.resolve("adopted"))),
  firstWins: () => new Promise((resolve, reject) => { resolve("first"); resolve("second"); reject(new Error("late")); }),
  resolveLength: () => new Promise((resolve, reject) => resolve(`${typeof resolve} ${resolve.length} ${typeof reject} ${reject.length}`)),
};
// A plain thenable given to resolve (promise-resolve-thenable.ts): adopted as a promise is.
export const thenables = {
  object: () => new Promise((resolve) => resolve({ then(f) { f("thenable"); } })),
  rejecting: () => new Promise((resolve) => resolve({ then(_f, r) { r("thenable rejected"); } })),
};
