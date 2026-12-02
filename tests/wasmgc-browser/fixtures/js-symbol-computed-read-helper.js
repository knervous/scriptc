// Vue's reactivity (builtInSymbols): every well-known symbol read off the global Symbol by name.
export function run() {
  const isSymbol = (v) => typeof v === "symbol";
  const builtIn = new Set(Object.getOwnPropertyNames(Symbol).filter((key) => key !== "arguments" && key !== "caller")
    .map((key) => Symbol[key]).filter(isSymbol));
  return `${builtIn.has(Symbol.iterator)} ${builtIn.has(Symbol.toStringTag)} ${builtIn.size > 10} ${typeof Symbol["for"]}`;
}
