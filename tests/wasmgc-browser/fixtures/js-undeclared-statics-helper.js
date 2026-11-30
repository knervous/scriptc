// @ts-nocheck
// Statics a class body never declares: written after the class, read through static accessors and `this` in static
// methods, created lazily with `??=` and `??`, written and called by a runtime key, inherited through the constructor
// chain and shadowed by a subclass's own write, and undefined before the first write.
class Flags {
  static get Diffuse() { return this._Diffuse; }
  static set Diffuse(value) {
    if (this._Diffuse === value) return;
    this._Diffuse = value;
    Flags._Changes++;
  }
  static Count() { return this._Changes; }
}
const before = String(Flags._Diffuse);
Flags._Diffuse = true;
Flags._Changes = 0;
Flags.Diffuse = false;
Flags.Diffuse = false;
Flags.Diffuse = true;
console.log(before, Flags.Diffuse, Flags.Count(), Flags._Changes);

class Tools {
  constructor(tag) { this.tag = tag; }
  static Twice(x) { return Tools.Mix(x, x); }
  static get Default() { return Tools._Default ?? (Tools._Default = new Tools("default")); }
}
function Mix(a, b, c = 0) { return a * 10 + b + c; }
Tools.Mix = Mix;
Tools.Version = "1.2";
Tools.Counter = 5;
Tools.Counter += 2;
class SubTools extends Tools {}
console.log(Tools.Twice(3), Tools.Mix(1, 2, 3), Tools.Default.tag, Tools.Default === Tools.Default, Tools.Counter);
console.log(SubTools.Version, SubTools.Mix(2, 2), SubTools.Counter);
SubTools.Version = "sub";
console.log(SubTools.Version, Tools.Version, String(Tools.Missing), String(SubTools.Missing));

class VertexData {
  constructor(n) { this.n = n; }
  static Count() { this._made = (this._made ?? 0) + 1; return this._made; }
}
VertexData.Kind = "vd";
VertexData._made = 0;
class Box extends VertexData {}
VertexData.CreatePlane = (size, opts) => new VertexData(size * (opts?.scale ?? 1));
VertexData.Registry ??= [];
VertexData.Registry.push("plane");
VertexData.Debug ||= "off";
console.log(VertexData.Kind, Box.Kind, VertexData.CreatePlane(2).n, Box.CreatePlane(3, { scale: 2 }).n);
console.log(VertexData.Count(), VertexData.Count(), Box.Count(), VertexData.Count(), VertexData.Registry.join(","), VertexData.Debug);
Box.Kind = "box";
console.log(Box.Kind, VertexData.Kind);

class Logger {
  static _Enabled(level, message) { Logger._Out.push(level + ":" + message); }
  static _Disabled() {}
  static get Out() { return Logger._Out.join("|"); }
  static set Levels(mask) {
    Logger.Log = Logger._Disabled;
    Logger.Warn = Logger._Disabled;
    for (const l of [1, 2]) {
      if ((mask & l) === l) Logger[this._Levels[l].name] = Logger._Enabled.bind(Logger, l);
    }
  }
  static Say(level, message) { Logger[this._Levels[level].name](message); }
}
Logger._Out = [];
Logger._Levels = [{}, { name: "Log" }, { name: "Warn" }];
Logger.Levels = 3;
Logger.Say(1, "a");
Logger.Say(2, "b");
Logger.Levels = 1;
Logger.Say(2, "c");
Logger.Log("d");
console.log(Logger.Out);
