// @options: {"npmStatic": ["cjsentry"]}
// A CommonJS package reached only through import(): its entry's whole export is a require of its build
// (`module.exports = require("./cjs/entry.production.js")`, React's entry once its NODE_ENV switch folds). The required
// module joins the program and the require loads it, once, when the import() evaluates the package.
async function main(): Promise<void> {
  console.log("before");
  const lib = await import("./dynamic-import-cjs-require-lib/entry.ts");
  console.log(lib.mode(), lib.twice(21), lib.loads());
  const again = await import("./dynamic-import-cjs-require-lib/entry.ts");
  console.log(again.loads());
}
void main();
