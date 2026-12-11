// An object made with Object.create(null) is declared as an interface it has no member of, and passed on.
export {};
class Uri { path: string; constructor(path: string) { this.path = path; } }
interface Service { readonly brand: undefined }
interface Environment extends Service { readonly home: Uri; readonly port: number; open(uri: Uri): boolean }
type Participant = (rule: (text: string) => void, environment: Environment) => void;
const participants: Participant[] = [
  (rule, environment) => { rule(environment.home ? environment.home.path : "no home"); },
  (rule) => { rule("second"); },
  (rule, environment) => { rule(typeof environment.open + (environment.port === undefined)); },
];
class Theme {
  private readonly environment: Environment = Object.create(null);
  rules(): string { const rules: string[] = []; for (const p of participants) p((text) => { rules.push(text); }, this.environment); return rules.join(); }
}
console.log(new Theme().rules());
const real: Environment = { brand: undefined, home: new Uri("/h"), port: 1, open: (uri) => uri.path === "/h" };
participants[0]!((text) => console.log(text, real.open(real.home)), real);
