// @known-defect(engine, native, native-any): a WasmGC page keeps the class type of a module that never runs, so an object behind a cast has no way into it
// @known-defect-expect: compile: record shapes must match exactly or width-coerce: expected 't0.Game'
// A class whose module never runs (imported only for its type) has no instances: what stands in for one is an ordinary
// object behind a cast, with the members the code reads and no others.
import type { Game } from "./type-only-class-stand-in-lib/game.ts";
import type { Zone } from "./type-only-class-stand-in-lib/zone.ts";
import { PlainView, World } from "./type-only-class-stand-in-lib/world.ts";

class Actor {
  readonly game: Game;
  readonly label: string;
  constructor(game: Game, label: string) { this.game = game; this.label = label; }
  describe(): string {
    const zone = this.game.zone;
    return `${this.label}: zone ${zone?.name ?? "none"}, loaded ${this.game.zone?.load("abc") ?? "nothing"}, objects ${this.game.world.add(2)}`;
  }
}
const world = new World();
const bare = new Actor({ world, zone: undefined } as never, "bare");
console.log(bare.describe());
console.log(bare.describe(), world.objects, bare.game.world === world);

const zone = { name: "stub", load: (id: string) => id.length * 2 } as unknown as Zone;
const game = { world, zone, count: 1, title: "fake", greet: (name: string) => `hello ${name}` } as unknown as Game;
const full = new Actor(game, "full");
console.log(full.describe(), game.greet("you"));
game.count += 2;
game.title = "renamed";
console.log(game.count, game.title, full.game === game);

const games = new Map<string, Game>([["a", game]]);
const first = games.get("a");
console.log(first === game, first?.title.length, games.get("b")?.title);
let current: Game | null = null;
const pick = (g: Game | null): void => { current = g; };
pick(game);
console.log((current as Game | null)?.count);
const view = new PlainView("leaf");
view.parent = new PlainView("root");
view.parent.parent = view.parent;
const viewed = { view, zone: undefined } as never as Game;
console.log(viewed.view?.path(), viewed.view === view, viewed.zone);
try { game.start(); } catch (e) { console.log((e as Error).name); }
