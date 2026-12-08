// Calling the function a class's getter answers: the getter runs, and the function gets the instance as `this`.
const id = (v) => v;
class Emitter {
  get event() { this._event ??= (listener, self) => { this.last = listener; listener.call(self, 1); return 5; }; return this._event; }
}
class Field { constructor() { this.f = () => 6; } get event() { return this.f; } }
class Method { event(listener) { return listener ? 7 : 8; } }
class Own { constructor() { this.event = function () { return this === kept ? 9 : 10; }; } }
class Below extends Emitter { get event() { return () => "below"; } get self() { return function () { return this.name; }; } name = "n"; get none() { return 3; } }
const seen = [];
for (const value of [new Emitter(), new Field(), new Method(), new Below()]) seen.push(id(value).event((v) => v));
const kept = new Own();
console.log(seen.join(), id(kept).event());
const e = new Emitter();
console.log(e.event(() => {}), e.event === e.event, typeof e.last, id(new Below()).self());
try { id(new Below()).none(); } catch (error) { console.log(error instanceof TypeError); }
console.log(id({ event: () => "object" }).event(), id(new Below()).event?.(), id(new Below()).missing?.());
