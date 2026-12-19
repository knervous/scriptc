// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/** `--define` values, keyed `process.env.NAME`: the executable sets each
 * variable when it starts, and the JavaScript `if` statements they decide
 * resolve at build time. */
export type Defines = Readonly<Record<string, string>>;

export function definedEnvValue(defines: Defines | undefined, name: string): string | undefined {
  const text = defines?.[`process.env.${name}`];
  if (text === undefined) return undefined;
  // The compile option's values are JSON text (`{ "process.env.NODE_ENV": "\"production\"" }`, as a bundler's define
  // takes them and compile() validates them): a JSON string is its value. Other text is the value as written (a caller
  // that passes the bare string). Read raw, the quoted text never equalled 'production', so every package's
  // NODE_ENV switch kept its development build (React's, whose named exports then had no binding).
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "string") return value;
  } catch {
    // not JSON: the bare value
  }
  return text;
}
