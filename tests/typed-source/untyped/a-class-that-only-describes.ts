// `abstract class Options { static default = {...}; constructor(readonly weak: boolean) {} }` that nothing extends: literals are given for it.
export {};
abstract class Options {
  static default = { boost: true, weak: false };
  constructor(readonly weak: boolean, readonly boost: boolean) { }
}
function score(text: string, options: Options = Options.default): string { return `${text} ${options.weak} ${options.boost}`; }
class Model {
  private readonly options: Options;
  constructor(options: Options | undefined = Options.default) { this.options = options; }
  run(scorer: (text: string, options?: Options) => string): string { return scorer("m", this.options); }
}
const made: any = { ...Options.default, weak: true };
console.log(score("a"), score("b", { weak: true, boost: false }), new Model().run(score), new Model(made).run(score), new Model(undefined).run((text, options) => text + (options === Options.default)));
function flag(args: unknown): boolean | undefined {
  type Args = { auto: boolean };
  let auto: boolean | undefined;
  if (args && typeof args === "object" && (args as Args).auto === true) auto = true;
  return auto;
}
console.log(flag({}), flag({ auto: true }), flag({ auto: 1 }), flag(null));
