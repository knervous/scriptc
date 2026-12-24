// A table type names what each instrument of a weather station reads; one generic class keeps an instrument's readings,
// and a function hands it out by a literal key. The class's members use Array, whose `flat` answers a conditional type:
// that does not make `Dial<Station["wind"]>` and `Dial<number>` two classes. The native page lane refused every such read
// (front-end rebase, 2026-12-18).

interface Gust { from: string; knots: number }
interface Station { wind: number; sky: string; storm: boolean; notes: string[]; gust: Gust }

class Dial<Reading> {
  readonly past: Reading[] = [];
  private onTurn: Array<(now: Reading, turns: number) => string> = [];
  readonly label: string;
  constructor(label: string) {
    this.label = label;
  }
  watch(say: (now: Reading, turns: number) => string): this {
    this.onTurn.push(say);
    return this;
  }
  turn(now: Reading): string {
    const turns = this.past.push(now);
    let line = this.label;
    for (let i = 0; i < this.onTurn.length; i++) line += " " + this.onTurn[i]!(now, turns);
    return line;
  }
}

const panel: { [Name in keyof Station]: Dial<Station[Name]> } = {
  wind: new Dial<number>("wind"),
  sky: new Dial<string>("sky"),
  storm: new Dial<boolean>("storm"),
  notes: new Dial<string[]>("notes"),
  gust: new Dial<Gust>("gust"),
};
function instrument<Name extends keyof Station>(name: Name): Dial<Station[Name]> {
  return panel[name];
}
function read<Name extends keyof Station>(name: Name, value: Station[Name]): void {
  console.log(instrument(name).turn(value));
}

instrument("wind").watch((knots, turns) => `${knots * 2} after ${turns}`).watch((knots) => knots.toFixed(1));
instrument("sky").watch((sky) => sky.toUpperCase());
instrument("storm").watch((storm) => (storm ? "take the sails in" : "carry on"));
instrument("notes").watch((notes) => notes.join(" / "));
instrument("gust").watch((gust, turns) => `${gust.from} ${gust.knots + turns}`);
read("wind", 12);
read("wind", 7.25);
read("sky", "clearing");
read("storm", true);
read("storm", false);
read("notes", ["swell", "low cloud"]);
read("gust", { from: "NW", knots: 31 });
console.log(panel.wind.past.length, panel.storm.past.indexOf(false), panel.gust.past[0]!.knots);
