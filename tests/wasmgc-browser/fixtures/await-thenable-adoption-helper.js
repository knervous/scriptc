// @ts-nocheck
// Thenables written in JavaScript, awaited where JavaScript allows them: a class whose instances settle through a then
// method, one that rejects, a function value given a then property, and an object whose then is not callable.
class Deferred {
  constructor(n) { this.n = n; }
  then(onFulfilled) { setTimeout(() => onFulfilled(this.n * 2), 0); }
}
class Refuser {
  then(_onFulfilled, onRejected) { onRejected(new Error("declined")); }
}

export async function adoptAll(log) {
  log("js class " + (await new Deferred(21)));
  const tagged = () => "plain";
  tagged.then = (resolve) => resolve("adopted");
  log("js function " + (await tagged));
  try {
    await new Refuser();
    log("not reached");
  } catch (e) {
    log("rejected " + e.message);
  }
  const plain = { then: 5 };
  log("non-callable then " + (await plain).then);
}
