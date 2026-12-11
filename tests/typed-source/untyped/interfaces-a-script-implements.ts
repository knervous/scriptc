// Interfaces whose values a JavaScript module makes, through an API that takes them as `<any>`: the provider, and the
// states its method answers, are the module's own instances, whose methods read `this`. Each is kept as it is. A model
// that the module was given and passes back stays the program's own, and so does its generic class.
import { mark, register } from "./script-helper/tokens.js";
interface IState { clone(): IState; equals(other: IState): boolean }
interface ILineTokens { tokens: number[]; endState: IState }
interface TokensProvider { getInitialState(): IState; tokenize(line: string, state: IState): ILineTokens }
interface Hover { contents: string; dispose?(): void }
interface HoverProvider { provideHover(word: string): Hover }
class NoState implements IState {
  clone(): IState { return this; }
  equals(other: IState): boolean { return other === this; }
}
const tokenizers = new Map<string, TokensProvider>(), hovers = new Map<string, HoverProvider>();
function setTokensProvider(id: string, provider: TokensProvider): void { tokenizers.set(id, provider); }
function registerHoverProvider(id: string, provider: HoverProvider): void { hovers.set(id, provider); }
class Lines {
  readonly ends: IState[] = [];
  constructor(private readonly provider: TokensProvider) { }
  run(lines: string[]): string {
    let state = this.provider.getInitialState();
    const out: string[] = [];
    for (const line of lines) {
      const result = this.provider.tokenize(line, state.clone());
      out.push(`${result.tokens.join("")}${result.endState.equals(state) ? "=" : "+"}`);
      this.ends.push(result.endState);
      state = result.endState;
    }
    return out.join(" ");
  }
}
class Items<T> {
  constructor(private readonly items: T[]) { }
  map<R>(f: (item: T) => R): R[] { return this.items.map(f); }
}
interface IModel { readonly uri: string; lines(): Items<string> }
class Model implements IModel {
  readonly uri = "file:///model";
  lines(): Items<string> { return new Items(["a", "b"]); }
}
interface IMarker { line: number; message: string }
function setMarkers(model: IModel, markers: IMarker[]): void {
  console.log(model.uri, model.lines().map((line) => line + "!").join(), markers.map((m) => `${m.line}:${m.message}`).join());
}
export const api = { setTokensProvider: <any>setTokensProvider, registerHoverProvider: <any>registerHoverProvider, setMarkers: <any>setMarkers };
register(api);
mark(api, new Model());
const lines = new Lines(tokenizers.get("brackets")!);
console.log(lines.run(["(a", "b)", "c", "((d))"]), lines.ends.length, lines.ends[1]!.equals(lines.ends[2]!.clone()));
const hover = hovers.get("brackets")!.provideHover("word");
console.log(hover.contents, typeof hover.dispose, (hovers.get("brackets") as any).asked);
const own = new NoState();
console.log(own.equals(own.clone()), new Lines({ getInitialState: () => own, tokenize: (line, state) => ({ tokens: [line.length], endState: state }) }).run(["xy"]));
