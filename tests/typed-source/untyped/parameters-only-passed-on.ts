// `setAction(action: Action) { this.action = compile(action); }` with `compile(action: any)`: the program gives it text too.
export {};
interface Action { token?: string; next?: string }
function compile(action: any): Action | string {
  if (!action) return { token: "" };
  return typeof action === "string" ? action : { token: action.token, next: action.next };
}
interface Rules { [name: string]: Rule[] }
class Rule {
  action: Action | string = "";
  setAction(action: Action): void { this.action = compile(action); }
}
class Loud extends Rule { override setAction(action: Action): void { super.setAction(action); console.log("set", typeof this.action); } }
const rules: Rules = [] as any;
const rows: any[] = [["a", "text"], ["b", { token: "t", next: "n" }], ["c", undefined], ["d", { token: "u" }]];
for (const row of rows) {
  const rule = row[0] === "d" ? new Loud() : new Rule();
  rule.setAction(row[1]);
  rules[row[0]] = new Array();
  rules[row[0]]!.push(rule);
}
new Rule().setAction({ token: "typed" });
console.log(Object.keys(rules).join(), JSON.stringify(rules["a"]), JSON.stringify(rules["b"]), JSON.stringify(rules["c"]), rules["e"] === undefined);
