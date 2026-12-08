// JSON.stringify of untyped values whose class inherits an abstract toJSON.
abstract class Step {
  abstract toJSON(): unknown;
  text(): string { return JSON.stringify(this.toJSON()); }
}
class Insert extends Step { n = 1; toJSON(): unknown { return { insert: this.n }; } }
class Remove extends Step { n = 2; toJSON(): unknown { return ["remove", this.n]; } }
const steps: Step[] = [new Insert(), new Remove()];
const loose: unknown = { steps, first: steps[0] };
console.log(JSON.stringify(loose));
console.log(steps.map((s) => s.text()).join(" "));
