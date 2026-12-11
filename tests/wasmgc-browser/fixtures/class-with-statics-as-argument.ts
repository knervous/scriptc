// A class with static fields given in place to a named function: its fields are set before the other arguments are evaluated.
const order: string[] = [];
const note = (what: string): string => { order.push(what); return what; };
interface Action { readonly title: string; run(): string }
const actions: Action[] = [];
function register(ctor: new () => Base, group?: string): Action { const made = new ctor(); actions.push(made); order.push("registered " + (group ?? "none")); return made; }
abstract class Base implements Action { title = ""; abstract run(): string; }
register(class First extends Base {
  static readonly id = note("first");
  constructor() { super(); this.title = First.id + "!"; }
  run(): string { return First.id; }
});
const second = register(class Second extends Base {
  static readonly id = note("second");
  static count = 0;
  constructor() { super(); this.title = Second.id; Second.count++; }
  run(): string { return Second.id + Second.count; }
}, note("group"));
console.log(actions.map((a) => a.title + ":" + a.run()).join(), second.run(), order.join());
export {};
