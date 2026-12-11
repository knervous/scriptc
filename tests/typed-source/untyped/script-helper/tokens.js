// A language's tokens from a JavaScript module: its states are instances whose methods read `this`.
class Depth {
  constructor(depth, last) { this._depth = depth; this.last = last; }
  clone() { return new Depth(this._depth, this.last); }
  equals(other) { return other instanceof Depth && other._depth === this._depth && other.last === this.last; }
}
class Adapter {
  constructor(name) { this._name = name; this.asked = 0; }
  provideHover(word) { this.asked++; return { contents: `${this._name}: ${word}`, dispose() { } }; }
}
export function register(api) {
  api.setTokensProvider("brackets", {
    getInitialState: () => new Depth(0, ""),
    tokenize(line, state) {
      let depth = state._depth;
      const tokens = [];
      for (const c of line) { if (c === "(") depth++; if (c === ")") depth--; tokens.push(depth); }
      return { tokens, endState: new Depth(depth, line) };
    },
  });
  api.registerHoverProvider("brackets", new Adapter("brackets"));
}
// A model it was given goes back as it is; the markers are its own data.
export function mark(api, model) { api.setMarkers(model, [{ line: 1, message: "first" }, { line: 3, message: "third" }]); }
