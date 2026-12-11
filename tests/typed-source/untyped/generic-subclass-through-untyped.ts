// A generic class that hands its type parameter to a generic base, made with `any`: its members are read by name.
class Base<T> {
  private done: boolean = false;
  readonly make: () => T;
  constructor(make: () => T) { this.make = make; }
  get value(): T { this.done = true; return this.make(); }
  get isDone(): boolean { return this.done; }
  run(): boolean { return this.done; }
}
class Later<T> extends Base<T> {
  constructor(make: () => T) { super(make); }
  own(): number { return 1; }
  get mine(): string { return "mine"; }
}
const later = new Later<any>(() => ({ x: 5 }));
console.log(later.isDone, later.run(), later.own(), later.mine);
console.log(later.value.x, later.isDone, later.run());
