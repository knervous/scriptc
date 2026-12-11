// An abstract getter no class implements, beside classes that have one: reads through an interface and untyped code.
interface Named { readonly label: string }
abstract class Planned implements Named { abstract get label(): string; say(): string { return "plan " + this.label; } }
class Done implements Named { get label(): string { return "done"; } }
class Plain { label = "plain"; }
function read(named: Named): string { return named.label; }
console.log(read(new Done()), read(new Plain()));
const things: any[] = [new Done(), new Plain()];
console.log(things.map((thing) => thing.label).join());
console.log(things.some((thing) => thing instanceof Planned));
function later(plan: Planned | undefined): string { return plan ? plan.say() + read(plan) : "none"; }
console.log(later(undefined));
