// `getValue<T>(key: string): T`: the caller names the type, and a missing setting answers undefined.
export {};
interface Settings { getValue<T>(key: string): T; getValue<T>(key: string, fallback: string): T }
class Table implements Settings {
  private readonly values: Record<string, unknown>;
  constructor(values: Record<string, unknown>) { this.values = values; }
  getValue(key: string): any { return this.values[key]; }
}
interface Options { speed?: number; indent: number }
class View {
  private motion: "auto" | "on" | "off";
  private delay: number;
  private readonly underline: boolean;
  private readonly settings: Settings;
  constructor(settings: Settings) {
    this.settings = settings;
    const update = () => this.describe();
    this.motion = settings.getValue("motion");
    this.delay = settings.getValue<number>("delay");
    this.underline = settings.getValue("underline");
    console.log(update(), this.reduced(), this.underline ? "line" : "none", this.delay === undefined, this.delay ?? 5);
    this.delay = this.delay || 7;
    console.log(this.delay * 2);
  }
  reduced(): boolean {
    const motion = this.motion;
    return motion === "on" || (motion === "auto" && this.delay > 1);
  }
  describe(): string {
    const speed = this.settings.getValue<number>("speed"), name = this.settings.getValue<string>("name");
    if (!speed) return `no speed, ${typeof name} ${name}`;
    const options: Options = { speed: this.settings.getValue<number>("other"), indent: speed * 2 };
    return `${speed} ${options.speed} ${options.indent} ${name.length}`;
  }
  enabled(): boolean { return this.settings.getValue<boolean>("enabled"); }
}
for (const values of [{}, { motion: "auto", delay: 3, underline: true, speed: 4, name: "n", enabled: true }]) {
  const view = new View(new Table(values));
  if (view.enabled()) console.log("enabled"); else console.log("disabled");
}
const json = { start: "a" } as { start: string }, wide: Options & { start?: string } = json as any;
wide.indent = 3;
console.log(JSON.stringify(json), wide.indent, wide.speed, wide.start);
