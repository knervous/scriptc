import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { IrModule } from "../../ir/ir.js";

// The LLVM lane's native any is chosen when the compiler loads (tests/typed-source/run.mjs sets it the same way).
process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
const { compile } = await import("../../index.js");

/** The module's IR as the native page lane with the untyped fallback lowers it (onLowered; the LLVM text is not used). */
async function lower(source: string): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-interface-member-flows-"));
  try {
    const entry = join(dir, "main.ts");
    await writeFile(entry, source);
    let lowered: IrModule | undefined;
    const result = await compile(entry, {
      outDir: dir, outPath: join(dir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", nodeHost: true,
      projectLib: true, experimentalTsNativeAny: true, experimentalTsUntyped: true, onLowered: (mod) => { lowered = mod; },
    });
    if (!result.ok) throw new Error(result.diagnostics.map((item) => `${item.code}: ${item.message}`).join("\n"));
    if (!lowered) throw new Error("no lowered module");
    return lowered;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The kinds of the expressions in a function's body, by the function's source name. */
function kindsIn(module: IrModule, name: string): Set<string> {
  const fn = module.functions.find((f) => f.name.replace(/^%+/, "") === name || f.name.endsWith(`.${name}`));
  if (!fn) throw new Error(`no function ${name}: ${module.functions.map((f) => f.name).join(", ")}`);
  const kinds = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      const kind = (node as { kind?: unknown }).kind;
      if (typeof kind === "string") kinds.add(kind);
      Object.values(node).forEach(walk);
    }
  };
  walk(fn.body);
  return kinds;
}

// interface-class-arms.ts memberFlow: a class's member typed by one interface, where the interface the class goes into asks
// for another (VS Code's TextModel `get tokenization(): ITokenizationTextModelPart` given for the bracket tokenizer's
// `tokenization: { getLineTokens(...) }`). What reaches the member's interface reaches the other, so the call through it is
// the class's method, not a read and a call on the untyped value.
test("a member typed by one interface, read where another is asked for, calls the class's own method", async () => {
  const module = await lower(`
interface ILineTokens { getCount(): number }
class LineTokens implements ILineTokens {
  constructor(private readonly text: string) {}
  getCount(): number { return this.text.length; }
}
export interface ITokenizationPart {
  getLineTokens(lineNumber: number): ILineTokens;
  forceTokenization(lineNumber: number): void;
}
class TokenizationPart implements ITokenizationPart {
  constructor(private readonly lines: string[]) {}
  getLineTokens(lineNumber: number): ILineTokens { return new LineTokens(this.lines[lineNumber - 1]!); }
  forceTokenization(lineNumber: number): void { void lineNumber; }
}
class Model {
  private readonly part: TokenizationPart;
  constructor(readonly lines: string[]) { this.part = new TokenizationPart(lines); }
  get tokenization(): ITokenizationPart { return this.part; }
  getLineCount(): number { return this.lines.length; }
}
export interface ISource {
  getLineCount(): number;
  tokenization: { getLineTokens(lineNumber: number): ILineTokens };
}
class Reader {
  constructor(private readonly source: ISource) {}
  total(): number {
    let n = 0;
    for (let i = 1; i <= this.source.getLineCount(); i++) n += this.source.tokenization.getLineTokens(i).getCount();
    return n;
  }
}
console.log(new Reader(new Model(["ab", "cde"])).total());
`);
  const kinds = kindsIn(module, "Reader.total");
  expect([kinds.has("dynFrom"), kinds.has("dynCall"), kinds.has("dynKeyGet")]).toEqual([false, false, false]);
});
