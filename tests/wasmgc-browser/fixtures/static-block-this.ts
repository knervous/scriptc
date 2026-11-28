// `this` in a class static block is the class: its static fields and methods, read and written through `this`.
class Counter {
  static count = 0;
  static label = "c";
  static describe(): string { return `${this.label}:${Counter.count}`; }
  static {
    this.count = 3;
    this.count = this.count + 2;
    console.log(this.describe(), this.count);
  }
}
class Tagged extends Counter {
  static tag = "";
  static { this.tag = `${this.label}-tagged`; }
}
console.log(Counter.count, Counter.describe(), Tagged.tag);
