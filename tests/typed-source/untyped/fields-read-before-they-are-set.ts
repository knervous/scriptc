// `private theme!: Theme` compared and tested before the first assignment: the field holds undefined.
export {};
interface Theme { name: string; color(id: string): string }
class Dark implements Theme { name = "dark"; color(id: string): string { return "d" + id; } }
class Light implements Theme { name = "light"; color(id: string): string { return "l" + id; } }
class Service {
  private _theme!: Theme;
  private _dark!: Dark;
  private _count!: number;
  private _text!: string | number;
  private _list!: string[];
  set(theme: Theme): string {
    const same = this._theme === theme, missing = !this._theme, name = `${this._theme?.name}`;
    this._theme = theme;
    return `${same} ${missing} ${name} ${this._theme.color("x")}`;
  }
  tests(): string {
    return `${typeof this._dark} ${this._dark ? 1 : 2} ${this._count === undefined} ${this._count ?? 7} ${this._count || 8} ${this._text === "x"} ${this._list === undefined} ${this._list?.length}`;
  }
  fill(): void { this._dark = new Dark(); this._count = 0; this._text = "x"; this._list = ["a"]; }
}
const service = new Service(), light = new Light();
console.log(service.set(light), service.set(light), service.set(new Dark()));
console.log(service.tests());
service.fill();
console.log(service.tests());
