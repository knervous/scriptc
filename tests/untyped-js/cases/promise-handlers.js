// A promise handler that is no function is ignored, also when it arrives as an untyped argument.
const wrap = (promise) => new class { then(a, b) { return promise.then(a, b); } catch(b) { return promise.catch(b); } one(a) { return promise.then(a); } }();
const good = () => wrap(Promise.resolve(3)), bad = () => wrap(Promise.reject(new Error("no")));
const settle = async (name, promise) => { try { console.log(name, "ok", await promise); } catch (error) { console.log(name, "rejected", error.message); } };
await settle("one handler, rejected", bad().then((v) => v));
await settle("rejection only, fulfilled", good().then(undefined, () => 1));
await settle("rejection only, rejected", bad().then(undefined, (e) => "caught " + e.message));
await settle("nulls", good().then(null, null));
await settle("numbers", bad().then(5, 6));
await settle("catch nothing", bad().catch());
await settle("catch, fulfilled", good().catch((e) => e));
await settle("one, nothing", good().one());
await settle("one, rejected", bad().one(7));
await settle("a handler that throws", bad().then((v) => v, () => { throw new TypeError("again"); }));
