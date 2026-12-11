class Plant {
  constructor(sku) { this.sku = sku; }
  label() { return "plant " + this.sku; }
}
class Seedling extends Plant {
  constructor(sku, weeks) { super(sku); this.weeks = weeks; }
  label() { return Plant.prototype.label.call(this) + ", " + this.weeks + " wk"; }
}
class Shelf {
  constructor() { this.sku = "shelf"; }
}
export function run(log) {
  const all = [new Plant("a"), new Seedling("b", 6)];
  for (const p of all) log(p.label());
  log(Plant.prototype.label.call({ sku: "plain" }) + " " + Plant.prototype.label.call(new Shelf()));
  log(Seedling.prototype.label.call(new Seedling("c", 2)));
}
