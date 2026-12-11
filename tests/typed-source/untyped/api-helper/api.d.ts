declare namespace demo {
  interface Options { readonly scale?: number }
  class Point { constructor(x: number, options?: Options); readonly x: number; twice(): number; static zero(): Point }
  const version: number;
  function make(x: number): Point;
  enum Severity { Hint = 1, Error = 8 }
  namespace languages { enum Kind { Method = 0, Keyword = 17 } function kinds(of: Kind): string }
}
