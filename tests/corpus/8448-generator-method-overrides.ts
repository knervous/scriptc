// Generator methods that override generator methods: called through the base type, with `super`, sent values and return().
class Base {
  readonly n: number;
  constructor(n: number) { this.n = n; }
  *values(): Generator<number, string, number> {
    const sent = yield this.n;
    yield sent * 2;
    return "base";
  }
  *plain(): Generator<number, void, undefined> { yield 1; }
}
class Replaced extends Base {
  override *plain(): Generator<number, void, undefined> { yield 2; yield* super.plain(); }
}
class Longer extends Replaced {
  override *values(): Generator<number, string, number> {
    try {
      const end = yield* super.values();
      yield 100;
      return "longer after " + end;
    } finally {
      console.log("closed");
    }
  }
}
for (const source of [new Base(5), new Replaced(6), new Longer(7)] as Base[]) {
  console.log([...source.plain()].join(","));
  const it = source.values();
  console.log(it.next(0).value, it.next(21).value, it.next(0).value, it.next(0).value);
  const early = source.values();
  console.log(early.next(0).value, early.return("stopped").value);
}
